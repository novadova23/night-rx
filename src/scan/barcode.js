// UPC-A / EAN-13 decoding from camera pixels, plus NDC extraction for drug packages.
// A US drug UPC is "3" + the 10-digit NDC + a check digit.

const WIDTHS = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'].map(s => [...s].map(Number));
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

export function isValidCheckDigit(code) {
  if (!/^\d{12,13}$/.test(code)) return false;
  const d = code.padStart(13, '0').split('').map(Number);
  let s = 0;
  for (let i = 0; i < 12; i++) s += d[i] * (i % 2 ? 3 : 1);
  return (10 - (s % 10)) % 10 === d[12];
}

/** The three possible hyphenations of the NDC inside a drug UPC-A ("3" + NDC10 + check). */
export function ndcCandidatesFromUpc(code) {
  if (!/^3\d{11}$/.test(code)) return [];
  const n = code.slice(1, 11);
  return [`${n.slice(0, 4)}-${n.slice(4, 8)}-${n.slice(8)}`, `${n.slice(0, 5)}-${n.slice(5, 8)}-${n.slice(8)}`, `${n.slice(0, 5)}-${n.slice(5, 9)}-${n.slice(9)}`];
}

function matchDigit(runs, at, unit) {
  // four runs = 7 modules; returns {digit, reversed (G parity), err}
  let best = { digit: -1, reversed: false, err: Infinity };
  for (let d = 0; d < 10; d++) for (const rev of [false, true]) {
    let err = 0;
    for (let k = 0; k < 4; k++) err += Math.abs(runs[at + k] / unit - WIDTHS[d][rev ? 3 - k : k]);
    if (err < best.err) best = { digit: d, reversed: rev, err };
  }
  return best;
}

function decodeRuns(runs, firstIsDark) {
  // runs alternate dark/light; try every dark run as the start guard
  for (let s = firstIsDark ? 0 : 1; s + 59 <= runs.length; s += 2) {
    let total = 0;
    for (let k = 0; k < 59; k++) total += runs[s + k];
    const unit = total / 95;
    if (unit < 0.8) continue;
    const near = (v, t) => Math.abs(v / unit - t) < 0.6;
    if (!near(runs[s], 1) || !near(runs[s + 1], 1) || !near(runs[s + 2], 1)) continue;
    if (s > 0 && runs[s - 1] < 4 * unit) continue;                       // quiet zone before
    if (s + 59 < runs.length && runs[s + 59] < 4 * unit) continue;       // and after
    let ok = true, left = '', parity = '', right = '';
    for (let i = 0; i < 6 && ok; i++) {
      const m = matchDigit(runs, s + 3 + 4 * i, unit);
      if (m.err > 1.6) ok = false; else { left += m.digit; parity += m.reversed ? 'G' : 'L'; }
    }
    if (!ok) continue;
    for (let k = 0; k < 5; k++) if (!near(runs[s + 27 + k], 1)) ok = false;
    for (let i = 0; i < 6 && ok; i++) {
      const m = matchDigit(runs, s + 32 + 4 * i, unit);
      if (m.err > 1.6 || m.reversed) ok = false; else right += m.digit;
    }
    if (!ok) continue;
    const first = PARITY.indexOf(parity);
    if (first < 0) continue;
    const code = first === 0 ? left + right : first + left + right;
    if (isValidCheckDigit(code)) return code;
  }
  return null;
}

function scanLine(lum, w, h, x0, y0, x1, y1) {
  const len = Math.round(Math.hypot(x1 - x0, y1 - y0));
  if (len < 100) return null;
  const v = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const x = Math.round(x0 + (x1 - x0) * i / len), y = Math.round(y0 + (y1 - y0) * i / len);
    v[i] = x >= 0 && x < w && y >= 0 && y < h ? lum[y * w + x] : 255;
  }
  // threshold against the local mid-point of min and max
  const win = Math.max(16, len >> 4), runs = [];
  let prev = -1, run = 0, firstDark = false;
  for (let i = 0; i < len; i++) {
    let mn = 255, mx = 0;
    for (let k = Math.max(0, i - win); k < Math.min(len, i + win); k += 2) { if (v[k] < mn) mn = v[k]; if (v[k] > mx) mx = v[k]; }
    const dark = mx - mn > 40 && v[i] < (mn + mx) / 2 ? 1 : 0;
    if (dark === prev) run++; else { if (prev >= 0) runs.push(run); else firstDark = dark === 1; prev = dark; run = 1; }
  }
  runs.push(run);
  if (runs.length < 59) return null;
  return decodeRuns(runs, firstDark) || decodeRuns(runs.slice().reverse(), (runs.length % 2 === 1) === firstDark);
}

/**
 * Find and decode one UPC-A or EAN-13 barcode.
 * @param {{data: Uint8ClampedArray, width: number, height: number}} image RGBA pixels
 * @param {{fine?: boolean}} [opts] fine: search a still photo at full resolution and out to its edges (slower; not for the live viewfinder)
 * @returns {string|null} 12 digits (UPC-A) or 13 digits (EAN-13), check digit verified
 */
export function decodeBarcode(image, { fine = false } = {}) {
  const { data, width: W, height: H } = image;
  const step = Math.max(1, Math.floor(Math.max(W, H) / (fine ? 2000 : 900)));
  const w = Math.floor(W / step), h = Math.floor(H / step), lum = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * step * W + x * step) * 4; lum[y * w + x] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8; }
  const cx = w / 2, cy = h / 2, half = Math.hypot(w, h) / 2;
  for (const base of [0, 90]) for (const off of [0, 6, -6, 12, -12, 18, -18]) {
    const a = (base + off) * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a);
    for (const frac of fine ? [0, 0.08, -0.08, 0.16, -0.16, 0.25, -0.25, 0.3, -0.3, 0.34, -0.34, 0.38, -0.38, 0.42, -0.42, 0.46, -0.46] : [0, 0.08, -0.08, 0.16, -0.16, 0.25, -0.25, 0.34, -0.34]) {
      const px = cx - dy * frac * (base ? w : h), py = cy + dx * frac * (base ? w : h);
      const code = scanLine(lum, w, h, px - dx * half, py - dy * half, px + dx * half, py + dy * half);
      if (code) return code;
    }
  }
  return null;
}
