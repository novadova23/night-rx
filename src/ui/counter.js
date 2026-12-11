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

/**
 * A separate worker for live preview counts, so a full count (shutter) never waits behind one.
 * count(imageData) resolves to the engine result, null if a newer call or close() superseded it,
 * or {error: true} if counting failed. After 3 failed worker starts it stops trying (the preview keeps working).
 */
export function createLiveCounter() {
  let w = null, seqL = 0, pending = null, dead = false, failures = 0;
  const FAIL = { error: true };
  const get = () => {
    if (w || dead) return w;
    try { w = new Worker(new URL('../count/worker.js', import.meta.url), { type: 'module' }); } catch { dead = true; return null; }
    w.onmessage = e => { if (pending && e.data.id === pending.id) { const p = pending; pending = null; if (e.data.type === 'result') failures = 0; p.resolve(e.data.type === 'result' ? e.data.result : FAIL); } };
    w.onerror = () => { if (pending) { pending.resolve(FAIL); pending = null; } w.terminate(); w = null; if (++failures >= 3) dead = true; };
    return w;
  };
  return {
    count(imageData, opts) {
      const wk = get();
      if (!wk) return Promise.resolve(FAIL);
      if (pending) pending.resolve(null);
      const id = ++seqL, image = { data: imageData.data, width: imageData.width, height: imageData.height };
      return new Promise(resolve => { pending = { id, resolve }; wk.postMessage({ type: 'count', id, image, opts: { force: true, ...opts } }, [image.data.buffer]); });
    },
    close() { dead = true; if (pending) { pending.resolve(null); pending = null; } if (w) { w.terminate(); w = null; } },
  };
}
