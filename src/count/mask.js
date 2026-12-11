// Colour analysis: find the tray, then the pixels that are pill material.
//
// Model: every tray pixel is (tray colour x a) + (white x b) — shading plus glare. Pixels that do not
// fit that model are pill candidates ("class A"). Pills with the tray's own hue (blue or purple on a
// blue tray) fit the model but are much brighter, so they are found by local brightness instead.
import { open, label, convexHull, fillConvex, grayOpen, gaussianBlur, median, percentile, otsu, kmeans } from './morph.js';

export const WORK_SIDE = 800;      // all thresholds below are tuned for this working size
export const LIVE_SIDE = 440;      // live preview counts: about a third of the time; within 1 of the full count on the test photos
const DARK_CUT = 0.5;              // dark trays: cut between floor/pill Otsu level and bright pill level (0-1)
const SURF_L = 0.5;                // no tray: weight of lightness against colour when telling pills from the surface
const SURF_MIN = 18;               // no tray: smallest colour distance (Lab units) that can be pill material
const RES_T = 0.06;                // max distance from the tray/glare model for a tray pixel (linear RGB)

/** Resample an RGBA image so its long side is WORK_SIDE. Returns {r,g,b: Float32Array (0-1, gamma), w, h, scale}. */
export function resample(image, side = WORK_SIDE) {
  const { data, width: W, height: H } = image;
  const scale = side / Math.max(W, H);
  const w = Math.max(1, Math.round(W * scale)), h = Math.max(1, Math.round(H * scale));
  const r = new Float32Array(w * h), g = new Float32Array(w * h), b = new Float32Array(w * h);
  if (scale < 1) {
    // box average: every source pixel lands in one destination bin
    const cnt = new Uint32Array(w * h);
    const xmap = new Int32Array(W);
    for (let x = 0; x < W; x++) xmap[x] = Math.min(w - 1, Math.floor(x * w / W));
    for (let y = 0; y < H; y++) {
      const row = Math.min(h - 1, Math.floor(y * h / H)) * w;
      let i = y * W * 4;
      for (let x = 0; x < W; x++, i += 4) { const j = row + xmap[x]; r[j] += data[i]; g[j] += data[i + 1]; b[j] += data[i + 2]; cnt[j]++; }
    }
    for (let j = 0; j < w * h; j++) { const c = cnt[j] * 255 || 1; r[j] /= c; g[j] /= c; b[j] /= c; }
  } else {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = Math.min(W - 1, Math.floor(x / scale)), sy = Math.min(H - 1, Math.floor(y / scale)), i = (sy * W + sx) * 4, j = y * w + x;
      r[j] = data[i] / 255; g[j] = data[i + 1] / 255; b[j] = data[i + 2] / 255;
    }
  }
  return { r, g, b, w, h, scale };
}

const LIN = new Float32Array(1024);
for (let i = 0; i < 1024; i++) LIN[i] = Math.pow(i / 1023, 2.2);
const lin = v => LIN[Math.min(1023, Math.max(0, Math.round(v * 1023)))];

/** CIE Lab scaled like 8-bit OpenCV (L 0-255, a and b centred on 128). */
export function toLab(img) {
  const n = img.w * img.h, L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const srgb = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  for (let i = 0; i < n; i++) {
    const R = srgb(img.r[i]), G = srgb(img.g[i]), Bl = srgb(img.b[i]);
    const X = (0.4124564 * R + 0.3575761 * G + 0.1804375 * Bl) / 0.95047, Y = 0.2126729 * R + 0.7151522 * G + 0.072175 * Bl, Z = (0.0193339 * R + 0.119192 * G + 0.9503041 * Bl) / 1.08883;
    const fx = f(X), fy = f(Y), fz = f(Z);
    L[i] = (116 * fy - 16) * 2.55; A[i] = 500 * (fx - fy) + 128; B[i] = 200 * (fy - fz) + 128;
  }
  return { L, A, B };
}

/** Fit each pixel as alpha*tray + beta*white. Returns null when no blue tray is visible. */
export function analyze(img) {
  const n = img.w * img.h;
  // strict tray sample: saturated mid-dark blue
  const sr = [], sg = [], sb = [];
  for (let i = 0; i < n; i++) {
    const R = img.r[i], G = img.g[i], B = img.b[i];
    const mx = Math.max(R, G, B), mn = Math.min(R, G, B), d = mx - mn;
    if (mx <= 0.15 || mx >= 0.7 || d <= 0.5 * mx || mx !== B) continue;
    const hue = 240 + 60 * (R - G) / d;               // blue-dominant branch of HSV hue
    if (hue < 222 || hue > 250) continue;
    sr.push(lin(R)); sg.push(lin(G)); sb.push(lin(B));
  }
  if (sr.length < 0.02 * n) return null;
  const step = Math.max(1, Math.floor(sr.length / 20000)), pick = a => median(a.filter((_, i) => i % step === 0));
  const T = [pick(sr), pick(sg), pick(sb)];
  // least squares onto [T, W]: (A^T A)^-1 A^T
  const tt = T[0] * T[0] + T[1] * T[1] + T[2] * T[2], tw = T[0] + T[1] + T[2], ww = 3, det = tt * ww - tw * tw;
  const alpha = new Float32Array(n), beta = new Float32Array(n), res = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const R = lin(img.r[i]), G = lin(img.g[i]), B = lin(img.b[i]);
    const pt = R * T[0] + G * T[1] + B * T[2], pw = R + G + B;
    let a = (ww * pt - tw * pw) / det, b = (tt * pw - tw * pt) / det;
    if (b < 0) { a = pt / tt; b = 0; }
    if (a < 0) { b = pw / 3; a = 0; }
    const dr = R - a * T[0] - b, dg = G - a * T[1] - b, db = B - a * T[2] - b;
    alpha[i] = a; beta[i] = b; res[i] = Math.sqrt(dr * dr + dg * dg + db * db);
  }
  return { alpha, beta, res, T };
}

const WHITE_REF = 0.86;        // linear level of the brightest neutral things (white pills, counter, glare) in a well-exposed photo

/**
 * Bring a photo to the exposure and colour balance the thresholds were tuned at, using the photo's own references:
 * the brightest neutral pixels for exposure, and the tint of glare on the tray for a warm or cool cast.
 * Mutates img. Returns {gain, cast, clipped} (clipped = share of pixels blown out to pure white).
 */
export function normalize(img) {
  const n = img.w * img.h, info = { gain: 1, cast: 1, clipped: 0 };
  let clip = 0;
  for (let i = 0; i < n; i++) if (img.r[i] > 0.985 && img.g[i] > 0.985 && img.b[i] > 0.985) clip++;
  info.clipped = clip / n;
  const an = analyze(img);
  if (!an) return info;
  const bright = [], tint = [];
  for (let i = 0; i < n; i += 3) {
    const a = an.alpha[i], b = an.beta[i];
    if (a < 0.15 && b > 0.2) bright.push(b);
    else if (a >= 0.3 && b >= 0.1 && b <= 0.6 && an.res[i] <= 0.1) { const g = lin(img.g[i]) - a * an.T[1]; if (g > 1e-3) tint.push((lin(img.r[i]) - a * an.T[0]) / g); }
  }
  // the tray is almost pure blue, so glare on it shows the light's red/green balance; blue is assumed to move the opposite way
  if (tint.length >= 400) { const rho = median(tint); if (Math.abs(rho - 1) > 0.06) info.cast = Math.min(1.5, Math.max(0.67, rho)); }
  if (bright.length >= 0.003 * n / 3) { const p99 = percentile(bright, 99); if (p99 < 0.72 || p99 > 0.92) info.gain = Math.min(2.5, Math.max(0.6, WHITE_REF / p99)); }
  if (info.gain !== 1 || info.cast !== 1) {
    const gr = info.gain / info.cast, gb = info.gain * info.cast, f = (v, k) => Math.pow(Math.min(1, lin(v) * k), 1 / 2.2);
    for (let i = 0; i < n; i++) { img.r[i] = f(img.r[i], gr); img.g[i] = f(img.g[i], info.gain); img.b[i] = f(img.b[i], gb); }
  }
  return info;
}

/** Tray region plus candidate pill pixels.
 *  Returns null if no tray; otherwise {hull, tsize, bright, candA, candB, trayish, edgeBand(frac)}. */
export function findCandidates(img, an) {
  const { w, h } = img, n = w * h, { alpha, beta, res, T } = an;
  const clsA = new Uint8Array(n), clsB = new Uint8Array(n), traylike = new Uint8Array(n), trayish = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const low = res[i] <= RES_T;
    clsA[i] = low ? 0 : 1;
    clsB[i] = low && alpha[i] < 0.15 && beta[i] > 0.3 ? 1 : 0;
    traylike[i] = low && alpha[i] >= 0.25 ? 1 : 0;
    trayish[i] = low && (alpha[i] >= 0.15 || alpha[i] * T[2] >= 0.5 * beta[i]) ? 1 : 0;
  }
  // tray = convex hull of the largest tray-coloured region
  const comps = label(open(traylike, w, h, 5), w, h, 8);
  if (!comps.n) return null;
  let big = 1;
  for (let l = 2; l <= comps.n; l++) if (comps.area[l] > comps.area[big]) big = l;
  const pts = [];
  for (let y = comps.minY[big]; y <= comps.maxY[big]; y++) {
    let x0 = -1, x1 = -1;
    for (let x = comps.minX[big]; x <= comps.maxX[big]; x++) if (comps.labels[y * w + x] === big) { if (x0 < 0) x0 = x; x1 = x; }
    if (x0 >= 0) { pts.push([x0, y]); if (x1 !== x0) pts.push([x1, y]); }
  }
  const hull = fillConvex(convexHull(pts), w, h);
  let hullArea = 0; for (let i = 0; i < n; i++) hullArea += hull[i];
  const tsize = Math.sqrt(hullArea);
  if (hullArea < 0.15 * n) return null;

  // same-hue pills? a good share of tray-model pixels are far brighter than the tray itself
  const trayAlpha = [];
  for (let i = 0; i < n; i += 3) if (traylike[i]) trayAlpha.push(alpha[i]);
  const med = median(trayAlpha);
  let brightShare = 0; for (const a of trayAlpha) if (a > 2.6 * med) brightShare++;
  const bright = brightShare / trayAlpha.length > 0.05;

  const candA = new Uint8Array(n), candB = new Uint8Array(n);
  if (bright) {
    // white top-hat of alpha: bright objects smaller than the window stand out from smooth tray lighting
    const a2 = new Float32Array(n);
    for (let i = 0; i < n; i++) a2[i] = Math.min(alpha[i], 6);
    const sm = gaussianBlur(a2, w, h, 1.2), bg = grayOpen(sm, w, h, Math.round(0.12 * tsize) | 1);
    const vals = [];
    for (let i = 0; i < n; i++) if (hull[i] && res[i] <= RES_T) vals.push(sm[i] - bg[i]);
    const thr = otsu(vals);
    for (let i = 0; i < n; i++) {
      const brightPix = res[i] <= RES_T && sm[i] - bg[i] > thr;
      candA[i] = hull[i] && (clsA[i] || brightPix) ? 1 : 0;
      if (brightPix) trayish[i] = 0;
    }
  } else {
    for (let i = 0; i < n; i++) { candA[i] = hull[i] && clsA[i] ? 1 : 0; candB[i] = hull[i] && clsB[i] ? 1 : 0; }
  }
  return { hull, tsize, bright, candA, candB, trayish };
}

/**
 * Dark (black or charcoal) tray: a large dark, near-neutral region with brighter pills on it.
 * Returns an analyze()-shaped model plus findCandidates()-shaped candidates, or null when there is no dark tray.
 * Pills are what stands out bright against the local tray floor (white top-hat of lightness, Otsu threshold).
 */
export function darkTray(img) {
  const { w, h } = img, n = w * h, Y = new Float32Array(n), dark = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const R = img.r[i], G = img.g[i], B = img.b[i], mx = Math.max(R, G, B), mn = Math.min(R, G, B);
    Y[i] = 0.299 * R + 0.587 * G + 0.114 * B;
    dark[i] = mx < 0.32 && mx - mn < 0.12 ? 1 : 0;
  }
  const comps = label(open(dark, w, h, 5), w, h, 8);
  if (!comps.n) return null;
  let big = 1;
  for (let l = 2; l <= comps.n; l++) if (comps.area[l] > comps.area[big]) big = l;
  if (comps.area[big] < 0.3 * n) return null;
  const pts = [];
  for (let y = comps.minY[big]; y <= comps.maxY[big]; y++) {
    let x0 = -1, x1 = -1;
    for (let x = comps.minX[big]; x <= comps.maxX[big]; x++) if (comps.labels[y * w + x] === big) { if (x0 < 0) x0 = x; x1 = x; }
    if (x0 >= 0) { pts.push([x0, y]); if (x1 !== x0) pts.push([x1, y]); }
  }
  const hull = fillConvex(convexHull(pts), w, h);
  let hullArea = 0; for (let i = 0; i < n; i++) hullArea += hull[i];
  if (hullArea < 0.3 * n) return null;
  const tsize = Math.sqrt(hullArea);
  const sm = Y, bg = grayOpen(sm, w, h, Math.round(0.12 * tsize) | 1);
  const vals = [];
  for (let i = 0; i < n; i += 2) if (hull[i]) vals.push(sm[i] - bg[i]);
  // Otsu splits floor from pills; touching pills on a dark tray are only separated by a thin dim seam,
  // so cut well up toward the pills' own brightness
  const o = Math.max(0.12, otsu(vals)), hi = percentile(vals.filter(v => v > o), 90);
  const thr = o + DARK_CUT * Math.max(0, hi - o);
  const candA = new Uint8Array(n), candB = new Uint8Array(n), trayish = new Uint8Array(n);
  const alpha = new Float32Array(n), beta = new Float32Array(n), res = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const pill = hull[i] && sm[i] - bg[i] > thr;
    candA[i] = pill ? 1 : 0;
    trayish[i] = !pill && dark[i] ? 1 : 0;
    // floor pixels fit the "tray" model perfectly; everything else does not (keeps the clean-floor tests meaningful)
    alpha[i] = trayish[i] ? 1 : 0; res[i] = trayish[i] ? 0 : 1;
  }
  return { an: { alpha, beta, res, T: [0, 0, 0] }, cd: { hull, tsize, bright: true, dark: true, candA, candB, trayish } };
}

/**
 * No tray: pills straight on a counter, a paper towel, a cloth. The surface is taken to be the biggest
 * colour cluster in the photo, and anything clearly unlike it is pill material. Always returns a model
 * (candidates may be empty), shaped like darkTray()'s, with cd.noTray set.
 */
export function plainSurface(img) {
  const { w, h } = img, n = w * h, lab = toLab(img);
  const step = Math.max(1, Math.floor(n / 20000)), m = Math.ceil(n / step), P = new Float32Array(m * 3);
  for (let j = 0, i = 0; i < n; i += step, j++) { P[3 * j] = lab.L[i] * SURF_L; P[3 * j + 1] = lab.A[i]; P[3 * j + 2] = lab.B[i]; }
  const km = kmeans(P, m, 3, 3, 15);
  let big = 0; for (let c = 1; c < 3; c++) if (km.counts[c] > km.counts[big]) big = c;
  const bL = km.centers[3 * big], bA = km.centers[3 * big + 1], bB = km.centers[3 * big + 2];
  const d = new Float32Array(n), vals = [];
  for (let i = 0; i < n; i++) { d[i] = Math.hypot(lab.L[i] * SURF_L - bL, lab.A[i] - bA, lab.B[i] - bB); if (i % 2 === 0) vals.push(d[i]); }
  const o = otsu(vals), above = vals.filter(v => v > o), hi = above.length ? percentile(above, 90) : o;
  const thr = Math.max(SURF_MIN, o + DARK_CUT * Math.max(0, hi - o));
  const hull = new Uint8Array(n).fill(1), candA = new Uint8Array(n), candB = new Uint8Array(n), trayish = new Uint8Array(n);
  const alpha = new Float32Array(n), beta = new Float32Array(n), res = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    candA[i] = d[i] > thr ? 1 : 0;
    trayish[i] = d[i] < Math.max(SURF_MIN, o) * 0.6 ? 1 : 0;
    alpha[i] = trayish[i]; res[i] = trayish[i] ? 0 : 1;
  }
  return { an: { alpha, beta, res, T: [0, 0, 0] }, cd: { hull, tsize: Math.sqrt(n), bright: true, dark: true, noTray: true, candA, candB, trayish } };
}
