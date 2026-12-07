// Runs the counting engine in a Web Worker (main-thread fallback if module workers are unavailable).
let worker = null, seq = 0;
const waiting = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('../count/worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = e => {
    const w = waiting.get(e.data.id); if (!w) return;
    waiting.delete(e.data.id);
    if (e.data.type === 'result') w.resolve(e.data); else w.reject(new Error(e.data.message || 'Counting failed.'));
  };
  worker.onerror = e => { for (const w of waiting.values()) w.reject(new Error(e.message || 'Counting failed.')); waiting.clear(); worker = null; };
  return worker;
}

/** @returns {Promise<{quality: {ok, reason}, result: {count, pills, reason}}>} */
export async function countInWorker(imageData, opts = {}) {
  const image = { data: new Uint8ClampedArray(imageData.data), width: imageData.width, height: imageData.height };
  try {
    const w = getWorker(), id = ++seq;
    return await new Promise((resolve, reject) => { waiting.set(id, { resolve, reject }); w.postMessage({ type: 'count', id, image, opts }, [image.data.buffer]); });
  } catch (err) {
    if (image.data.length) throw err;                       // worker ran and failed: report it
    const [{ countPills }, { photoQuality }] = await Promise.all([import('../count/engine.js'), import('../count/quality.js')]);
    const copy = { data: new Uint8ClampedArray(imageData.data), width: imageData.width, height: imageData.height };
    const quality = opts.force ? { ok: true, reason: null } : photoQuality(copy);
    return { quality, result: quality.ok ? countPills(copy, opts) : { count: 0, pills: [], reason: quality.reason } };
  }
}
