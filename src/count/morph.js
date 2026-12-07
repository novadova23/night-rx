// Binary and grayscale image primitives used by the counting engine.
// Everything works on flat typed arrays (row-major, width w, height h) and is worker-safe.

const INF = 1e20;

/** Squared Euclidean distance from every pixel to the nearest pixel where mask[i] === feature.
 *  Returns {d2: Float32Array, nearest: Int32Array|null} (nearest = index of that pixel, -1 if none). */
export function distSq(mask, w, h, feature = 0, wantNearest = false) {
  const n = w * h;
  const g = new Float64Array(n);
  const rowOf = wantNearest ? new Int32Array(n) : null;
  const size = Math.max(w, h);
  const f = new Float64Array(size), z = new Float64Array(size + 1), v = new Int32Array(size);
  // columns
  for (let x = 0; x < w; x++) {
    let any = false;
    for (let y = 0; y < h; y++) { const on = mask[y * w + x] === feature; f[y] = on ? 0 : INF; if (on) any = true; }
    if (!any) { for (let y = 0; y < h; y++) { g[y * w + x] = INF; if (rowOf) rowOf[y * w + x] = -1; } continue; }
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < h; q++) {
      let s;
      for (;;) {
        const p = v[k];
        s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p);
        if (s <= z[k]) k--; else break;
      }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < h; q++) {
      while (z[k + 1] < q) k++;
      const p = v[k];
      g[q * w + x] = (q - p) * (q - p) + f[p];
      if (rowOf) rowOf[q * w + x] = f[p] >= INF ? -1 : p;
    }
  }
  // rows
  const d2 = new Float32Array(n);
  const nearest = wantNearest ? new Int32Array(n) : null;
  for (let y = 0; y < h; y++) {
    const off = y * w;
    let k = -1;
    for (let q = 0; q < w; q++) {
      const fq = g[off + q];
      if (fq >= INF) continue;
      let s = -INF;
      while (k >= 0) {
        const p = v[k];
        s = ((fq + q * q) - (g[off + p] + p * p)) / (2 * q - 2 * p);
        if (s <= z[k]) k--; else break;
      }
      k++; v[k] = q; z[k] = k === 0 ? -INF : s; z[k + 1] = INF;
    }
    if (k < 0) { for (let q = 0; q < w; q++) { d2[off + q] = INF; if (nearest) nearest[off + q] = -1; } continue; }
    let j = 0;
    for (let q = 0; q < w; q++) {
      while (z[j + 1] < q) j++;
      const p = v[j];
      d2[off + q] = (q - p) * (q - p) + g[off + p];
      if (nearest) nearest[off + q] = rowOf[off + p] * w + p;
    }
  }
  return { d2, nearest };
}

/** Erode a 0/1 mask with a disc of diameter k (pixels). */
export function erode(mask, w, h, k) {
  const r2 = (k / 2) * (k / 2);
  const { d2 } = distSq(mask, w, h, 0);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = mask[i] && d2[i] > r2 ? 1 : 0;
  return out;
}

/** Dilate a 0/1 mask with a disc of diameter k (pixels). */
export function dilate(mask, w, h, k) {
  const r2 = (k / 2) * (k / 2);
  const { d2 } = distSq(mask, w, h, 1);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = d2[i] <= r2 ? 1 : 0;
  return out;
}

export function open(mask, w, h, k) { return dilate(erode(mask, w, h, k), w, h, k); }

/** Euclidean distance to the nearest zero pixel (0 outside the mask). */
export function distanceTransform(mask, w, h) {
  const { d2 } = distSq(mask, w, h, 0);
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = mask[i] ? Math.sqrt(Math.min(d2[i], 1e12)) : 0;
  return out;
}

function slide1d(src, dst, n, stride, off, k, isMax, idx) {
  // sliding-window min/max with window k (odd), truncated at the ends (monotonic deque)
  const r = k >> 1;
  let head = 0, tail = 0;
  for (let i = 0; i < n + r; i++) {
    if (i < n) {
      const val = src[off + i * stride];
      while (tail > head && (isMax ? src[off + idx[tail - 1] * stride] <= val : src[off + idx[tail - 1] * stride] >= val)) tail--;
      idx[tail++] = i;
    }
    const c = i - r;
    if (c >= 0) {
      while (idx[head] < c - r) head++;
      dst[off + c * stride] = src[off + idx[head] * stride];
    }
  }
}

function grayRect(src, w, h, k, isMax) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), idx = new Int32Array(Math.max(w, h) + 1);
  for (let y = 0; y < h; y++) slide1d(src, tmp, w, 1, y * w, k, isMax, idx);
  for (let x = 0; x < w; x++) slide1d(tmp, out, h, w, x, k, isMax, idx);
  return out;
}

/** Grayscale opening / closing with a k x k square. */
export function grayOpen(src, w, h, k) { return grayRect(grayRect(src, w, h, k, false), w, h, k, true); }
export function grayClose(src, w, h, k) { return grayRect(grayRect(src, w, h, k, true), w, h, k, false); }

export function gaussianBlur(src, w, h, sigma) {
  const r = Math.max(1, Math.ceil(sigma * 3));
  const ker = new Float32Array(2 * r + 1);
  let s = 0;
  for (let i = -r; i <= r; i++) { ker[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); s += ker[i + r]; }
  for (let i = 0; i < ker.length; i++) ker[i] /= s;
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let a = 0;
    for (let i = -r; i <= r; i++) { const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i; a += src[y * w + xx] * ker[i + r]; }
    tmp[y * w + x] = a;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let a = 0;
    for (let i = -r; i <= r; i++) { const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i; a += tmp[yy * w + x] * ker[i + r]; }
    out[y * w + x] = a;
  }
  return out;
}

/** Connected components. conn = 8 or 4. Returns {labels: Int32Array (0 = background), n, area, minX, minY, maxX, maxY, sumX, sumY}. */
export function label(mask, w, h, conn = 8) {
  const labels = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  const area = [0], minX = [0], minY = [0], maxX = [0], maxY = [0], sumX = [0], sumY = [0];
  let n = 0;
  for (let start = 0; start < w * h; start++) {
    if (!mask[start] || labels[start]) continue;
    n++;
    let sp = 0, a = 0, x0 = w, y0 = h, x1 = -1, y1 = -1, sx = 0, sy = 0;
    stack[sp++] = start; labels[start] = n;
    while (sp) {
      const i = stack[--sp], x = i % w, y = (i - x) / w;
      a++; sx += x; sy += y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          if (conn === 4 && dx && dy) continue;
          const xx = x + dx; if (xx < 0 || xx >= w) continue;
          const j = yy * w + xx;
          if (mask[j] && !labels[j]) { labels[j] = n; stack[sp++] = j; }
        }
      }
    }
    area.push(a); minX.push(x0); minY.push(y0); maxX.push(x1); maxY.push(y1); sumX.push(sx); sumY.push(sy);
  }
  return { labels, n, area, minX, minY, maxX, maxY, sumX, sumY };
}

/** Fill background holes that do not touch the border and are smaller than maxArea.
 *  If keep is given, holes whose pixels are mostly keep (> 0.5) are left open. Mutates and returns mask. */
export function fillEnclosed(mask, w, h, maxArea, keep = null) {
  const inv = new Uint8Array(w * h);
  for (let i = 0; i < inv.length; i++) inv[i] = mask[i] ? 0 : 1;
  const c = label(inv, w, h, 4);
  const fill = new Uint8Array(c.n + 1);
  const keepCount = keep ? new Int32Array(c.n + 1) : null;
  if (keep) for (let i = 0; i < inv.length; i++) if (c.labels[i] && keep[i]) keepCount[c.labels[i]]++;
  for (let l = 1; l <= c.n; l++) {
    if (c.area[l] >= maxArea) continue;
    if (c.minX[l] === 0 || c.minY[l] === 0 || c.maxX[l] === w - 1 || c.maxY[l] === h - 1) continue;
    if (keep && keepCount[l] / c.area[l] > 0.5) continue;
    fill[l] = 1;
  }
  for (let i = 0; i < inv.length; i++) if (fill[c.labels[i]]) mask[i] = 1;
  return mask;
}

/** Convex hull (monotone chain) of [x, y] points; returns hull in order. */
export function convexHull(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  const upper = [];
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  lower.pop(); upper.pop();
  return lower.concat(upper);
}

export function polygonArea(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(a) / 2;
}

/** Sides [long, short] of the minimum-area rectangle around a convex polygon. */
export function minAreaRect(hull) {
  if (hull.length < 2) return [0, 0];
  if (hull.length === 2) return [Math.hypot(hull[1][0] - hull[0][0], hull[1][1] - hull[0][1]), 0];
  let best = Infinity, out = [0, 0];
  for (let i = 0; i < hull.length; i++) {
    const p = hull[i], q = hull[(i + 1) % hull.length];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (!len) continue;
    const ux = (q[0] - p[0]) / len, uy = (q[1] - p[1]) / len;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const r of hull) { const a = r[0] * ux + r[1] * uy, b = -r[0] * uy + r[1] * ux; if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b; }
    const A = (a1 - a0) * (b1 - b0);
    if (A < best) { best = A; out = [Math.max(a1 - a0, b1 - b0), Math.min(a1 - a0, b1 - b0)]; }
  }
  return out;
}

/** Rasterize a convex polygon into a 0/1 mask. */
export function fillConvex(poly, w, h) {
  const out = new Uint8Array(w * h);
  if (poly.length < 3) return out;
  let y0 = Infinity, y1 = -Infinity;
  for (const p of poly) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  for (let y = Math.max(0, Math.ceil(y0)); y <= Math.min(h - 1, Math.floor(y1)); y++) {
    let xa = Infinity, xb = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      if ((p[1] <= y && q[1] >= y) || (q[1] <= y && p[1] >= y)) {
        const x = p[1] === q[1] ? null : p[0] + (y - p[1]) * (q[0] - p[0]) / (q[1] - p[1]);
        if (x === null) { xa = Math.min(xa, p[0], q[0]); xb = Math.max(xb, p[0], q[0]); } else { if (x < xa) xa = x; if (x > xb) xb = x; }
      }
    }
    for (let x = Math.max(0, Math.ceil(xa)); x <= Math.min(w - 1, Math.floor(xb)); x++) out[y * w + x] = 1;
  }
  return out;
}

export function median(arr) {
  if (!arr.length) return NaN;
  const a = Float64Array.from(arr).sort();
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

export function percentile(arr, p) {
  if (!arr.length) return NaN;
  const a = Float64Array.from(arr).sort();
  const pos = (a.length - 1) * p / 100, lo = Math.floor(pos), hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

/** Otsu threshold over values (128 bins). */
export function otsu(values) {
  let lo = Infinity, hi = -Infinity;
  for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!(hi > lo)) return lo;
  const bins = 128, hist = new Float64Array(bins);
  for (const v of values) hist[Math.min(bins - 1, Math.floor((v - lo) / (hi - lo) * bins))]++;
  const total = values.length;
  let mt = 0; for (let i = 0; i < bins; i++) mt += (i + 0.5) * hist[i] / total;
  let w0 = 0, m0 = 0, best = -1, arg = 0;
  for (let i = 0; i < bins; i++) {
    w0 += hist[i] / total; m0 += (i + 0.5) * hist[i] / total;
    const s = (mt * w0 - m0) ** 2 / (w0 * (1 - w0) + 1e-9);
    if (s > best) { best = s; arg = i; }
  }
  return lo + (arg + 1) / bins * (hi - lo);   // upper edge of the last bin in the low class
}

/** Deterministic k-means on rows of dimension dim (flat Float32Array). Returns {centers, assign}. */
export function kmeans(data, count, dim, k, iters = 20) {
  const centers = new Float32Array(k * dim);
  // farthest-point initialisation, starting from the point farthest from the mean
  const mean = new Float64Array(dim);
  for (let i = 0; i < count; i++) for (let d = 0; d < dim; d++) mean[d] += data[i * dim + d] / count;
  const dist = new Float64Array(count).fill(Infinity);
  let pick = 0, far = -1;
  for (let i = 0; i < count; i++) { let s = 0; for (let d = 0; d < dim; d++) s += (data[i * dim + d] - mean[d]) ** 2; if (s > far) { far = s; pick = i; } }
  for (let c = 0; c < k; c++) {
    for (let d = 0; d < dim; d++) centers[c * dim + d] = data[pick * dim + d];
    far = -1;
    for (let i = 0; i < count; i++) {
      let s = 0; for (let d = 0; d < dim; d++) s += (data[i * dim + d] - centers[c * dim + d]) ** 2;
      if (s < dist[i]) dist[i] = s;
      if (dist[i] > far) { far = dist[i]; pick = i; }
    }
  }
  const assign = new Int32Array(count), sums = new Float64Array(k * dim), counts = new Int32Array(k);
  for (let it = 0; it < iters; it++) {
    sums.fill(0); counts.fill(0);
    let changed = 0;
    for (let i = 0; i < count; i++) {
      let best = Infinity, arg = 0;
      for (let c = 0; c < k; c++) { let s = 0; for (let d = 0; d < dim; d++) s += (data[i * dim + d] - centers[c * dim + d]) ** 2; if (s < best) { best = s; arg = c; } }
      if (assign[i] !== arg) { assign[i] = arg; changed++; }
      counts[arg]++;
      for (let d = 0; d < dim; d++) sums[arg * dim + d] += data[i * dim + d];
    }
    for (let c = 0; c < k; c++) if (counts[c]) for (let d = 0; d < dim; d++) centers[c * dim + d] = sums[c * dim + d] / counts[c];
    if (!changed && it) break;
  }
  return { centers, assign, counts };
}
