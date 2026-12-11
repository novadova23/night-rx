// countPills: count pills in one tray photo, entirely on-device.
//
// Pipeline (all at an 800 px working size):
//   1. model the tray colour and glare; pixels that do not fit are pill material
//   2. measure isolated pills to learn one pill's size, shape and colour
//   3. correct for perspective (far pills look smaller)
//   4. isolated blobs count as one pill; piles are explained by placing the learned pill shape
//   5. whatever pill material is left over is counted by area and flagged doubtful
import { open, erode, dilate, distSq, distanceTransform, label, fillEnclosed, grayOpen, grayClose, median, percentile, kmeans } from './morph.js';
import { resample, normalize, toLab, analyze, findCandidates, darkTray, plainSurface } from './mask.js';
import { blobStats, singleStats, meanTemplate, barTemplate, buildKernels, placeTemplates, MAX_ASPECT } from './split.js';

const DARK_TINT = 4.5;   // dark trays: a blob's mean a*/b* must be this close to the isolated pills' (Lab units)
const TAU = 0.72, LAM = 0.3, L_WEIGHT = 0.4, CREVICE = 12;
const SCALES = [0.75, 0.85, 0.95, 1.05, 1.15, 1.25];

function splitByKMeans(xs, ys, k) {
  const data = new Float32Array(xs.length * 2);
  for (let i = 0; i < xs.length; i++) { data[2 * i] = xs[i]; data[2 * i + 1] = ys[i]; }
  const { centers } = kmeans(data, xs.length, 2, k, 30), out = [];
  for (let c = 0; c < k; c++) out.push([centers[2 * c], centers[2 * c + 1]]);
  return out;
}

/**
 * @param {{data: Uint8ClampedArray, width: number, height: number}} image RGBA pixels
 * @param {{trayOnly?: boolean}} [opts] trayOnly (default true): ignore anything not on the tray floor
 * @returns {{count: number, pills: Array<{x: number, y: number, doubtful: boolean}>, scale: number, reason: null|'no-pills', uncertain: string[]}}
 *          uncertain may hold 'lighting', 'no-tray' (counted without a tray), 'many-doubtful', 'area'
 *          pill coordinates are in the input image's pixels
 */
export function countPills(image, opts = {}) {
  const trayOnly = opts.trayOnly !== false;
  const img = resample(image, opts.workSide), { w, h, scale } = img, n = w * h;
  const empty = reason => ({ count: 0, pills: [], scale, reason, uncertain: [] });
  const norm = normalize(img);
  let an = analyze(img), cd = an && findCandidates(img, an);
  if (!cd) ({ an, cd } = darkTray(img) || plainSurface(img));   // no blue tray: a black tray, else whatever surface the pills are on
  const { hull, tsize, bright, trayish } = cd;

  const minPill = Math.max(30, 0.0004 * tsize * tsize);   // a pill is at least ~2% of the tray's width; smaller blobs are specks
  const maxPill = 0.02 * tsize * tsize;
  const stage = mask => {
    const dt = distanceTransform(mask, w, h), bs = blobStats(mask, w, h, dt);
    return { mask, dt, labels: bs.labels, blobs: bs.blobs, ss: singleStats(bs.blobs, minPill, maxPill) };
  };
  const edgeBand = k => { const e = erode(hull, w, h, Math.round(k * tsize) | 1); for (let i = 0; i < n; i++) e[i] = e[i] ? 0 : 1; return e; };
  const edge10 = edgeBand(0.10), edge6 = edgeBand(0.06), edge20 = edgeBand(0.20);   // 20% reaches across the trough
  // remove blobs near the tray edge that are not surrounded by tray floor (trough, rim, fingers)
  // clean floor: tray-coloured and not hazy. The clear trough and glare are hazy (high white share).
  const cleanFloor = () => { const m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = an.res[i] <= 0.06 && an.alpha[i] >= 0.25 && an.beta[i] < 0.12 ? 1 : 0; return m; };
  // strict: test blobs in the outer 20% against clean floor (used when there is no pill model to reject junk)
  const keepOnFloor = (mask, strict = false) => {
    const ground = strict ? cleanFloor() : trayish, need = strict ? 0.6 : 0.5;
    const cf = label(mask, w, h, 8), near = distSq(mask, w, h, 1, true);
    const tot = new Int32Array(cf.n + 1), on = new Int32Array(cf.n + 1), atEdge = new Uint8Array(cf.n + 1);
    for (let i = 0; i < n; i++) {
      if (mask[i]) { if ((strict ? edge20 : edge10)[i]) atEdge[cf.labels[i]] = 1; continue; }
      const d2 = near.d2[i];
      if (d2 > 3.5 * 3.5 && d2 <= 8.5 * 8.5) { const l = cf.labels[near.nearest[i]]; tot[l]++; if (ground[i]) on[l]++; }
    }
    for (let i = 0; i < n; i++) { const l = cf.labels[i]; if (l && atEdge[l] && on[l] < need * Math.max(tot[l], 1)) mask[i] = 0; }
    return mask;
  };
  const pills = [];
  const add = (x, y, doubtful) => pills.push({ x: x / scale, y: y / scale, doubtful });
  const finish = extra => {
    // reasons the count deserves a careful look; the screen shows a banner when there are any
    const uncertain = [];
    if (norm.gain !== 1 || norm.cast !== 1 || norm.clipped > 0.003) uncertain.push('lighting');
    if (cd.noTray) uncertain.push('no-tray');
    const doubtful = pills.filter(p => p.doubtful).length;
    if (pills.length >= 8 && doubtful > 0.25 * pills.length) uncertain.push('many-doubtful');
    if (extra && extra.areaUnits !== undefined && Math.abs(extra.areaUnits - pills.length) > Math.max(3, 0.18 * pills.length)) uncertain.push('area');
    const out = { count: pills.length, pills, scale, reason: pills.length ? null : 'no-pills', uncertain };
    if (opts.debug) out.debug = { bright, tsize, ...extra };
    return out;
  };

  const bothClasses = new Uint8Array(n);
  for (let i = 0; i < n; i++) bothClasses[i] = cd.candA[i] | cd.candB[i];
  let st = stage(open(cd.candA, w, h, 5));
  // neutral-white pills look like glare to the colour model; bring the white class in
  if ((!st.ss || st.ss.blobs.length < 4) && !bright) st = stage(open(bothClasses, w, h, 5));
  if (!st.ss) {
    // too few pills to learn a size from (0-2 on the tray): accept only clean, pill-shaped blobs away from the edge
    let m = open(bothClasses, w, h, 5);
    if (trayOnly) m = keepOnFloor(m, true);
    for (const b of blobStats(m, w, h, distanceTransform(m, w, h)).blobs) {
      if (b.a < minPill || b.a > maxPill || b.sol < 0.88 || b.len > MAX_ASPECT * b.wid) continue;
      if (b.x0 <= 1 || b.y0 <= 1 || b.x1 >= w - 2 || b.y1 >= h - 2) continue;      // cut off by the frame: rim glare, not a pill
      if (trayOnly && edge10[Math.round(b.cy) * w + Math.round(b.cx)]) continue;
      add(b.cx, b.cy, true);
    }
    return finish({ few: true });
  }
  let fg = st.mask;
  const lab = toLab(img);

  // keep only material whose colour matches the isolated pills (drops glare, fingers, the counter)
  if (!bright || cd.dark) {
    const sm = new Uint8Array(n), ids = new Set(st.ss.blobs.map(b => b.id));
    for (let i = 0; i < n; i++) sm[i] = ids.has(st.labels[i]) ? 1 : 0;
    const inner = erode(sm, w, h, 3), idx = [];
    for (let i = 0; i < n; i++) if (inner[i]) idx.push(i);
    if (idx.length > 200) {
      const P = new Float32Array(idx.length * 3);
      idx.forEach((i, j) => { P[3 * j] = lab.L[i] * L_WEIGHT; P[3 * j + 1] = lab.A[i]; P[3 * j + 2] = lab.B[i]; });
      const km = kmeans(P, idx.length, 3, 2, 20);
      let centers = [[km.centers[0], km.centers[1], km.centers[2]], [km.centers[3], km.centers[4], km.centers[5]]];
      const share = Math.min(km.counts[0], km.counts[1]) / idx.length, gap = Math.hypot(centers[0][0] - centers[1][0], centers[0][1] - centers[1][1], centers[0][2] - centers[1][2]);
      if (share < 0.25 || gap < 25) centers = [[0, 1, 2].map(d => median(idx.map((_, j) => P[3 * j + d])))];   // one colour, not a two-tone capsule
      const dist = i => { let m = Infinity; for (const c of centers) { const d = Math.hypot(lab.L[i] * L_WEIGHT - c[0], lab.A[i] - c[1], lab.B[i] - c[2]); if (d < m) m = d; } return m; };
      const tol = Math.min(30, Math.max(14, percentile(idx.map(dist), 85) * 1.5));
      const kept = new Uint8Array(n);
      if (cd.dark) {
        // dark tray: pill brightness varies with shade, so judge whole blobs by majority (drops glare streaks, keeps shaded pills)
        // and by mean tint, which is steady across a pill even when its brightness is not: glare on black plastic is bluer than any pill
        const cl = label(fg, w, h, 8), ok = new Int32Array(cl.n + 1), sa = new Float64Array(cl.n + 1), sb = new Float64Array(cl.n + 1);
        for (let i = 0; i < n; i++) { const l = cl.labels[i]; if (!l) continue; sa[l] += lab.A[i]; sb[l] += lab.B[i]; if (dist(i) < tol) ok[l]++; }
        const ca = median(idx.map(i => lab.A[i])), cb = median(idx.map(i => lab.B[i]));
        const good = l => ok[l] >= 0.5 * cl.area[l] && Math.hypot(sa[l] / cl.area[l] - ca, sb[l] / cl.area[l] - cb) <= DARK_TINT;
        for (let i = 0; i < n; i++) { const l = cl.labels[i]; kept[i] = l && good(l) ? 1 : 0; }
      } else for (let i = 0; i < n; i++) kept[i] = fg[i] && dist(i) < tol ? 1 : 0;
      fg = kept;
    }
  }
  fg = open(fillEnclosed(fg, w, h, 0.9 * st.ss.A1, trayish), w, h, 5);

  if (trayOnly) fg = keepOnFloor(fg);

  const fin = stage(fg), ss = fin.ss || { ...st.ss, blobs: [] };
  const { A1, th: TH, wid: WID, len: LEN } = ss;

  // perspective: pill size as a linear function of image row
  let slope = 0, ymid = h / 2;
  if (ss.blobs.length) {
    const ys = ss.blobs.map(b => b.cy), rel = ss.blobs.map(b => Math.sqrt(b.a / A1));
    ymid = median(ys);
    if (ys.length >= 6 && Math.max(...ys) - Math.min(...ys) > 0.25 * h) {
      const my = ys.reduce((a, b) => a + b, 0) / ys.length, mr = rel.reduce((a, b) => a + b, 0) / rel.length;
      let sxy = 0, sxx = 0;
      for (let i = 0; i < ys.length; i++) { sxy += (ys[i] - my) * (rel[i] - mr); sxx += (ys[i] - my) ** 2; }
      slope = sxx ? sxy / sxx : 0;
    }
  }
  const scaleAt = y => Math.min(1.3, Math.max(0.7, 1 + slope * (y - ymid)));

  // crevices: dark lines between touching pills (thin bright highlights are capped first so they do not fake one)
  const Lc = new Float32Array(n), op7 = grayOpen(lab.L, w, h, 7);
  for (let i = 0; i < n; i++) Lc[i] = Math.min(lab.L[i], op7[i] + 4);
  const closed = grayClose(Lc, w, h, Math.round(Math.max(5, WID * 0.45)) | 1);
  let core = new Uint8Array(n);
  for (let i = 0; i < n; i++) core[i] = fg[i] && closed[i] - Lc[i] <= CREVICE ? 1 : 0;
  core = fillEnclosed(core, w, h, 0.25 * A1);

  // isolated blobs are one pill each; everything else is a pile
  const multiIds = new Set();
  let areaUnits = 0;
  for (const b of fin.blobs) {
    const f = scaleAt(b.cy), r = b.a / (A1 * f * f);
    if (r < 0.45 || b.th < 0.6 * TH * f) continue;
    const atEdge = edge10[Math.round(b.cy) * w + Math.round(b.cx)];
    if (trayOnly && r < 0.7 && atEdge) continue;
    areaUnits += r;
    if (r < 1.45 && b.sol > 0.85 && b.len < 1.3 * LEN) { add(b.cx, b.cy, r < 0.6 || r > 1.3); continue; }
    if (trayOnly && r > 3.5 && b.sol > 0.8 && b.th > 1.5 * TH) {
      let touches = false;
      for (let y = b.y0; y <= b.y1 && !touches; y++) for (let x = b.x0; x <= b.x1; x++) if (fin.labels[y * w + x] === b.id && edge10[y * w + x]) { touches = true; break; }
      if (touches) { areaUnits -= r; continue; }     // big featureless slab at the rim, not a pile
    }
    multiIds.add(b.id);
  }
  const multi = new Uint8Array(n), rem = new Float32Array(n);
  for (let i = 0; i < n; i++) if (multiIds.has(fin.labels[i])) { multi[i] = 1; rem[i] = core[i]; }

  if (multiIds.size) {
    const tpl = ss.blobs.length ? meanTemplate(fin.labels, w, ss.blobs, LEN) : barTemplate(LEN, WID);
    const angles = LEN / WID < 1.18 ? [0] : [0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165];
    const placed = placeTemplates(rem, multi, w, h, buildKernels(tpl, angles, SCALES), { tau: TAU, lam: LAM, scaleAt, edge: trayOnly ? edge6 : null, where: multi });
    for (const p of placed) add(p.x, p.y, p.fit < 0.85);

    // leftovers: pill material no template explained (pills half hidden under others)
    const leftBin = new Uint8Array(n);
    for (let i = 0; i < n; i++) leftBin[i] = rem[i] > 0 ? 1 : 0;
    const left = open(leftBin, w, h, Math.round(Math.max(3, WID * 0.45)) | 1), dl = distanceTransform(left, w, h);
    const groups = label(dilate(left, w, h, Math.round(WID * 0.5) | 1), w, h, 8);
    const gx = Array.from({ length: groups.n + 1 }, () => []), gy = Array.from({ length: groups.n + 1 }, () => []), gth = new Float32Array(groups.n + 1);
    for (let i = 0; i < n; i++) if (left[i]) { const l = groups.labels[i]; gx[l].push(i % w); gy[l].push((i / w) | 0); if (dl[i] > gth[l]) gth[l] = dl[i]; }
    for (let l = 1; l <= groups.n; l++) {
      const a = gx[l].length; if (a < 20) continue;
      const cx = gx[l].reduce((s, v) => s + v, 0) / a, cy = gy[l].reduce((s, v) => s + v, 0) / a, f = scaleAt(cy), r = a / (A1 * f * f);
      if (!((r >= 0.42 && gth[l] >= 0.5 * TH * f) || (r >= 0.25 && gth[l] >= 0.75 * TH * f))) continue;
      const k = Math.max(1, Math.round(r));
      if (k === 1) add(cx, cy, true); else for (const [x, y] of splitByKMeans(gx[l], gy[l], k)) add(x, y, true);
    }
  }
  return finish({ A1, wid: WID, len: LEN, singles: ss.blobs.length, areaUnits });
}
