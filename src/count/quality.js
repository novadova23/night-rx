// Quick checks that a photo is worth counting, so a bad shot gets a "retake" prompt
// instead of a confident wrong number.
import { resample, normalize, analyze, findCandidates, darkTray } from './mask.js';
import { percentile } from './morph.js';

const DARK_MEAN = 0.2;        // mean brightness (0-1) below this is too dark; test photos sit at 0.39-0.55
const DARK_PEAK = 0.5;        // ...unless the brightest 2% (the pills) are well lit: a black tray has a low mean by nature
const BRIGHT_CLIP = 0.003;     // share of pixels blown out to pure white; test photos are under 0.0005
const BLUR_RATIO = 0.16;      // edge strength / contrast; sharp photos are 0.25+, a 4 px blur is ~0.13

/** @returns {{ok: boolean, reason: null|'dark'|'bright'|'blurry', tray?: boolean}} tray: a blue or black tray was found (no tray is allowed) */
export function photoQuality(image) {
  const img = resample(image), { w, h } = img, n = w * h, Y = new Float32Array(n);
  let mean = 0;
  for (let i = 0; i < n; i++) { Y[i] = 0.299 * img.r[i] + 0.587 * img.g[i] + 0.114 * img.b[i]; mean += Y[i]; }
  if (mean / n < DARK_MEAN && percentile(Array.from(Y.filter((_, i) => i % 3 === 0)), 98) < DARK_PEAK) return { ok: false, reason: 'dark' };
  if (normalize(img).clipped > BRIGHT_CLIP) return { ok: false, reason: 'bright' };
  const an = analyze(img), cd = (an && findCandidates(img, an)) || darkTray(img)?.cd;
  const tray = !!cd;
  const grad = [], lum = [];
  for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) {
    const i = y * w + x;
    if (cd && !cd.hull[i]) continue;
    grad.push(Math.hypot(Y[i + 1] - Y[i - 1], Y[i + w] - Y[i - w]) / 2); lum.push(Y[i]);
  }
  const range = percentile(lum, 95) - percentile(lum, 5);
  if (range > 0 && percentile(grad, 99) / range < BLUR_RATIO) return { ok: false, reason: 'blurry', tray };
  return { ok: true, reason: null, tray };
}
