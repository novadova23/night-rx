// On-device storage. Two implementations of one interface: IndexedDB for the app, memory for tests.
//
// CountRecord = {id, clientId, ts, user, count, memo, ndc|null, product|null, photoKey|null, pills: [{x, y, doubtful}]}
// Product     = {ndc (11 digits), name, strength, form}

export const DEFAULT_SETTINGS = Object.freeze({ user: '', dotColor: 'teal', dotSize: 0.5, trayOnly: true, contacts: [], countMode: 'photo' });

const saveError = cause => Object.assign(new Error('Could not save to this phone. Check free storage and try again.'), { cause });
const byNewest = (a, b) => b.ts - a.ts;

export class MemoryStore {
  constructor({ failWrites = false } = {}) { this.fail = failWrites; this.counts = new Map(); this.settings = {}; this.products = new Map(); this.images = new Map(); this.catalog = []; }
  async _w(fn) { if (this.fail) throw saveError(); return fn(); }
  saveCount(rec) { return this._w(() => { const id = rec.clientId; if (!this.counts.has(id)) this.counts.set(id, { ...rec, id }); return id; }); }
  async listCounts({ ndc } = {}) { return [...this.counts.values()].filter(r => !ndc || r.ndc === ndc).sort(byNewest); }
  updateCount(id, patch) { return this._w(() => { const r = this.counts.get(id); if (r) this.counts.set(id, { ...r, ...patch, id }); }); }
  deleteCount(id) { return this._w(() => { this.counts.delete(id); }); }
  async getSettings() { return { ...DEFAULT_SETTINGS, ...this.settings }; }
  putSettings(patch) { return this._w(() => { Object.assign(this.settings, patch); }); }
  putProduct(p) { return this._w(() => { this.products.set(p.ndc, p); }); }
  async getProduct(ndc) { return this.products.get(ndc) || null; }
  putCatalog(list) { return this._w(() => { this.catalog = list.slice(); }); }
  async getCatalog() { return this.catalog.slice(); }
  putPack(p) { return this._w(() => { this.pack = p; }); }
  async getPack() { return this.pack || null; }
  putImage(key, blob) { return this._w(() => { this.images.set(key, blob); }); }
  async getImage(key) { return this.images.has(key) ? this.images.get(key) : null; }
}

const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export class IdbStore {
  constructor(db) { this.db = db; }
  static async open(name = 'night-rx') {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore('counts', { keyPath: 'id' }).createIndex('ndc', 'ndc');
      db.createObjectStore('products', { keyPath: 'ndc' });
      db.createObjectStore('images');
      db.createObjectStore('kv');
    };
    return new IdbStore(await req(r));
  }
  _tx(stores, mode, fn) {
    return new Promise((res, rej) => {
      let out;
      const tx = this.db.transaction(stores, mode);
      tx.oncomplete = () => res(out);
      tx.onerror = tx.onabort = () => rej(mode === 'readwrite' ? saveError(tx.error) : tx.error);
      Promise.resolve(fn(tx)).then(v => { out = v; }, e => { try { tx.abort(); } catch { /* already finished */ } rej(e); });
    });
  }
  saveCount(rec) {
    return this._tx('counts', 'readwrite', async tx => {
      const s = tx.objectStore('counts'), id = rec.clientId;
      if (!(await req(s.get(id)))) s.add({ ...rec, id });
      return id;
    });
  }
  async listCounts({ ndc } = {}) {
    const all = await this._tx('counts', 'readonly', tx => req(ndc ? tx.objectStore('counts').index('ndc').getAll(ndc) : tx.objectStore('counts').getAll()));
    return all.sort(byNewest);
  }
  updateCount(id, patch) { return this._tx('counts', 'readwrite', async tx => { const s = tx.objectStore('counts'), r = await req(s.get(id)); if (r) s.put({ ...r, ...patch, id }); }); }
  deleteCount(id) { return this._tx('counts', 'readwrite', tx => { tx.objectStore('counts').delete(id); }); }
  async getSettings() { return { ...DEFAULT_SETTINGS, ...(await this._tx('kv', 'readonly', tx => req(tx.objectStore('kv').get('settings'))) || {}) }; }
  putSettings(patch) { return this._tx('kv', 'readwrite', async tx => { const s = tx.objectStore('kv'); s.put({ ...(await req(s.get('settings')) || {}), ...patch }, 'settings'); }); }
  putProduct(p) { return this._tx('products', 'readwrite', tx => { tx.objectStore('products').put(p); }); }
  async getProduct(ndc) { return (await this._tx('products', 'readonly', tx => req(tx.objectStore('products').get(ndc)))) || null; }
  putCatalog(list) { return this._tx('kv', 'readwrite', tx => { tx.objectStore('kv').put(list, 'catalog'); }); }
  async getCatalog() { return (await this._tx('kv', 'readonly', tx => req(tx.objectStore('kv').get('catalog')))) || []; }
  putPack(p) { return this._tx('kv', 'readwrite', tx => { tx.objectStore('kv').put(p, 'pack'); }); }
  async getPack() { return (await this._tx('kv', 'readonly', tx => req(tx.objectStore('kv').get('pack')))) || null; }
  putImage(key, blob) { return this._tx('images', 'readwrite', tx => { tx.objectStore('images').put(blob, key); }); }
  async getImage(key) { return (await this._tx('images', 'readonly', tx => req(tx.objectStore('images').get(key)))) ?? null; }
}

/** The app's store: IndexedDB when available. */
export async function openStore() {
  return typeof indexedDB === 'undefined' ? new MemoryStore() : IdbStore.open();
}
