// Web Worker wrapper: keeps counting off the main thread so the screen never freezes.
// in:  {type: 'count', id, image: {data, width, height}, opts}
// out: {type: 'result', id, quality, result}  or  {type: 'error', id, message}
import { countPills } from './engine.js';
import { photoQuality } from './quality.js';

self.onmessage = e => {
  const { type, id, image, opts } = e.data || {};
  if (type !== 'count') return;
  try {
    const quality = opts && opts.force ? { ok: true, reason: null } : photoQuality(image);
    const result = quality.ok ? countPills(image, opts) : { count: 0, pills: [], scale: 1, reason: quality.reason };
    self.postMessage({ type: 'result', id, quality, result });
  } catch (err) {
    self.postMessage({ type: 'error', id, message: String(err && err.message || err) });
  }
};
