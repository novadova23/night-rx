// Turning a pill mask into individual pills: blob measurements, the single-pill size estimate,
// a shape template learned from isolated pills, and greedy template placement inside piles.
import { label, convexHull, polygonArea, minAreaRect, dilate, median } from './morph.js';

/** Measure connected blobs of a mask. dt = distance transform of the same mask (for thickness). */
export function blobStats(mask, w, h, dt, minArea = 20) {
  const c = label(mask, w, h, 8), blobs = [];
  for (let l = 1; l <= c.n; l++) {
    const a = c.area[l];
    if (a < minArea) continue;
    const pts = [];
    let th = 0;
    for (let y = c.minY[l]; y <= c.maxY[l]; y++) {
      let x0 = -1, x1 = -1;
      for (let x = c.minX[l]; x <= c.maxX[l]; x++) {
        const i = y * w + x;
        if (c.labels[i] !== l) continue;
        if (x0 < 0) x0 = x; x1 = x;
        if (dt && dt[i] > th) th = dt[i];
      }
      if (x0 >= 0) { pts.push([x0, y]); if (x1 !== x0) pts.push([x1, y]); }
    }
    const hull = convexHull(pts), [long, short] = minAreaRect(hull);
    blobs.push({ id: l, a, cx: c.sumX[l] / a, cy: c.sumY[l] / a, sol: a / Math.max(polygonArea(hull), 1), len: long + 1, wid: short + 1, th,
      x0: c.minX[l], y0: c.minY[l], x1: c.maxX[l], y1: c.maxY[l] });
  }
  return { labels: c.labels, blobs };
}

/** Size and shape of one pill, from the most common size class among solid blobs. */
export const MAX_ASPECT = 3.6;   // longest pill we expect, length / width

export function singleStats(blobs, minArea = 30, maxArea = Infinity) {
  const solid = blobs.filter(b => b.sol > 0.88 && b.a >= minArea && b.a <= maxArea && b.len <= MAX_ASPECT * b.wid);
  if (solid.length < 3) return null;
  let best = -1, A = 0;
  for (const s of solid) {
    let cnt = 0;
    for (const o of solid) if (o.a > 0.75 * s.a && o.a < 1.33 * s.a) cnt++;
    const score = cnt * Math.sqrt(s.a);
    if (score > best) { best = score; A = s.a; }
  }
  let s2 = solid.filter(b => b.a > 0.7 * A && b.a < 1.4 * A);
  if (s2.length < 3) return null;
  A = median(s2.map(b => b.a));
  s2 = solid.filter(b => b.a > 0.7 * A && b.a < 1.4 * A);
  if (s2.length < 3) return null;
  const med = k => median(s2.map(b => b[k]));
  return { A1: med('a'), wid: med('wid'), len: med('len'), th: med('th'), blobs: s2 };
}

/** Average shape of the single pills, rotated so the long axis is horizontal. Returns {T: Uint8Array, S}. */
export function meanTemplate(labels, w, singles, LEN) {
  const S = Math.ceil(LEN * 0.75) * 2 + 1, c = S >> 1, acc = new Float32Array(S * S);
  for (const b of singles) {
    let sxx = 0, syy = 0, sxy = 0;
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (labels[y * w + x] === b.id) { const dx = x - b.cx, dy = y - b.cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), cs = Math.cos(th), sn = Math.sin(th);
    for (let v = 0; v < S; v++) for (let u = 0; u < S; u++) {
      const x = Math.round(b.cx + (u - c) * cs - (v - c) * sn), y = Math.round(b.cy + (u - c) * sn + (v - c) * cs);
      if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && labels[y * w + x] === b.id) acc[v * S + u]++;
    }
  }
  const T = new Uint8Array(S * S);
  for (let i = 0; i < T.length; i++) T[i] = acc[i] / singles.length > 0.5 ? 1 : 0;
  return { T, S };
}

/** Fallback template when no singles are available: a rounded bar of the given size. */
export function barTemplate(LEN, WID) {
  const S = Math.ceil(LEN * 0.75) * 2 + 1, c = S >> 1, T = new Uint8Array(S * S), r = WID / 2, half = Math.max(0, LEN / 2 - r);
  for (let v = 0; v < S; v++) for (let u = 0; u < S; u++) {
    const dx = Math.max(0, Math.abs(u - c) - half), dy = v - c;
    if (dx * dx + dy * dy <= r * r) T[v * S + u] = 1;
  }
  return { T, S };
}

function runsOf(T, S) {
  // one horizontal run per row (templates are convex enough for this)
  const c = S >> 1, rows = [];
  let area = 0;
  for (let v = 0; v < S; v++) {
    let a = -1, b = -1;
    for (let u = 0; u < S; u++) if (T[v * S + u]) { if (a < 0) a = u; b = u; }
    if (a >= 0) { rows.push(v - c, a - c, b - c); area += b - a + 1; }
  }
  return { rows: Int16Array.from(rows), area };
}

/** Rotated and scaled copies of the template as run lists: body, body dilated by 1.5 px, body dilated by 2.5 px. */
export function buildKernels(tpl, angles, scales) {
  const { T, S } = tpl, c = S >> 1, out = [];
  for (const s of scales) for (const ang of angles) {
    const R = new Uint8Array(S * S), cs = Math.cos(ang * Math.PI / 180), sn = Math.sin(ang * Math.PI / 180);
    for (let v = 0; v < S; v++) for (let u = 0; u < S; u++) {
      const x = Math.round(c + ((u - c) * cs - (v - c) * sn) / s), y = Math.round(c + ((u - c) * sn + (v - c) * cs) / s);
      if (x >= 0 && x < S && y >= 0 && y < S && T[y * S + x]) R[v * S + u] = 1;
    }
    out.push({ scale: s, body: runsOf(R, S), grow3: runsOf(dilate(R, S, S, 3), S), grow5: runsOf(dilate(R, S, S, 5), S) });
  }
  return out;
}

function prefixRows(arr, w, h) {
  const P = new Float32Array((w + 1) * h);
  for (let y = 0; y < h; y++) { let s = 0; const o = y * (w + 1); P[o] = 0; for (let x = 0; x < w; x++) { s += arr[y * w + x]; P[o + x + 1] = s; } }
  return P;
}

function runSum(P, w, h, runs, x, y) {
  const r = runs.rows;
  let s = 0;
  for (let i = 0; i < r.length; i += 3) {
    const yy = y + r[i]; if (yy < 0 || yy >= h) continue;
    const a = Math.max(0, x + r[i + 1]), b = Math.min(w - 1, x + r[i + 2]);
    if (b >= a) s += P[yy * (w + 1) + b + 1] - P[yy * (w + 1) + a];
  }
  return s;
}

function runSumDirect(arr, w, h, runs, x, y) {
  const r = runs.rows;
  let s = 0;
  for (let i = 0; i < r.length; i += 3) {
    const yy = y + r[i]; if (yy < 0 || yy >= h) continue;
    const a = Math.max(0, x + r[i + 1]), b = Math.min(w - 1, x + r[i + 2]);
    for (let xx = yy * w + a, e = yy * w + b; xx <= e; xx++) s += arr[xx];
  }
  return s;
}

function runClear(arr, w, h, runs, x, y) {
  const r = runs.rows;
  for (let i = 0; i < r.length; i += 3) {
    const yy = y + r[i]; if (yy < 0 || yy >= h) continue;
    const a = Math.max(0, x + r[i + 1]), b = Math.min(w - 1, x + r[i + 2]);
    for (let xx = yy * w + a, e = yy * w + b; xx <= e; xx++) arr[xx] = 0;
  }
}

/** Greedily place pill templates on `rem` (pill material not yet explained) inside piles.
 *  Clears explained material from rem and returns [{x, y, fit}].
 *  opts: {tau, lam, scaleAt(y), edge: Uint8Array|null, where: Uint8Array (only search here)} */
export function placeTemplates(rem, fg, w, h, kernels, opts) {
  const { tau, lam, scaleAt, edge, where } = opts, placed = [];
  for (let pass = 0; pass < 4; pass++) {
    const P = prefixRows(rem, w, h), F = prefixRows(fg, w, h), cand = [];
    for (let y = 0; y < h; y += 2) {
      const target = 0.95 * scaleAt(y);
      let nearest = Infinity;
      for (const k of kernels) nearest = Math.min(nearest, Math.abs(k.scale - target));
      const tol = Math.max(0.08, nearest + 1e-6);
      for (let x = 0; x < w; x += 2) {
        if (!where[y * w + x]) continue;
        let best = -Infinity, arg = -1;
        for (let ki = 0; ki < kernels.length; ki++) {
          const k = kernels[ki];
          if (Math.abs(k.scale - target) > tol) continue;
          const ins = runSum(P, w, h, k.body, x, y) / k.body.area;
          if (ins < tau - lam) continue;
          const ring = (runSum(F, w, h, k.grow5, x, y) - runSum(F, w, h, k.body, x, y)) / Math.max(1, k.grow5.area - k.body.area);
          const resp = ins - lam * ring;
          if (resp > best) { best = resp; arg = ki; }
        }
        if (arg >= 0 && best > tau - lam) cand.push([best, x, y, arg]);
      }
    }
    cand.sort((a, b) => b[0] - a[0]);
    let added = 0;
    for (const [, x, y, ki] of cand) {
      const k = kernels[ki], ins = runSumDirect(rem, w, h, k.body, x, y) / k.body.area;
      if (ins < tau) continue;
      if (edge && ins < 0.85 && edge[y * w + x]) continue;
      runClear(rem, w, h, k.grow3, x, y);
      placed.push({ x, y, fit: ins });
      added++;
    }
    if (!added) break;
  }
  return placed;
}
