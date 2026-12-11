import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore, DEFAULT_SETTINGS } from '../src/data/store.js';

const rec = (over = {}) => ({ clientId: 'c' + Math.random(), ts: Date.now(), user: 'Brandon', count: 54, memo: '', ndc: null, product: null, photoKey: null, pills: [], ...over });

test('saved counts list newest first', async () => {
  const s = new MemoryStore();
  await s.saveCount(rec({ ts: 1000, count: 1 })); await s.saveCount(rec({ ts: 3000, count: 3 })); await s.saveCount(rec({ ts: 2000, count: 2 }));
  assert.deepEqual((await s.listCounts()).map(r => r.count), [3, 2, 1]);
});

test('listCounts filters by NDC', async () => {
  const s = new MemoryStore();
  await s.saveCount(rec({ ndc: '00093035010' })); await s.saveCount(rec({ ndc: '42858080101' })); await s.saveCount(rec());
  assert.equal((await s.listCounts({ ndc: '00093035010' })).length, 1);
  assert.equal((await s.listCounts()).length, 3);
});

test('saving twice with the same clientId stores one record', async () => {
  const s = new MemoryStore(), r = rec({ clientId: 'same' });
  const [a, b] = await Promise.all([s.saveCount(r), s.saveCount(r)]);
  assert.equal(a, b);
  assert.equal((await s.listCounts()).length, 1);
});

test('updateCount patches a record and deleteCount removes it', async () => {
  const s = new MemoryStore(), id = await s.saveCount(rec());
  await s.updateCount(id, { ndc: '00093035010', memo: 'recount' });
  assert.equal((await s.listCounts())[0].memo, 'recount');
  await s.deleteCount(id);
  assert.equal((await s.listCounts()).length, 0);
});

test('a failed write rejects with an Error and stores nothing', async () => {
  const s = new MemoryStore({ failWrites: true });
  await assert.rejects(() => s.saveCount(rec()), /Could not save/);
  assert.equal((await s.listCounts()).length, 0);
});

test('settings start at the defaults and merge on put', async () => {
  const s = new MemoryStore();
  assert.deepEqual(await s.getSettings(), DEFAULT_SETTINGS);
  assert.deepEqual(DEFAULT_SETTINGS, { user: '', dotColor: 'teal', dotSize: 0.5, trayOnly: true, contacts: [], countMode: 'photo' });
  await s.putSettings({ dotColor: 'yellow' });
  assert.deepEqual(await s.getSettings(), { ...DEFAULT_SETTINGS, dotColor: 'yellow' });
});

test('products, catalog and images round-trip', async () => {
  const s = new MemoryStore();
  await s.putProduct({ ndc: '00093035010', name: 'Oxycodone', strength: '5 mg', form: '' });
  assert.equal((await s.getProduct('00093035010')).name, 'Oxycodone');
  assert.equal(await s.getProduct('nope'), null);
  await s.putCatalog([{ ndc: '1', name: 'A', strength: '', form: '' }]);
  assert.equal((await s.getCatalog()).length, 1);
  await s.putImage('k', 'blob');
  assert.equal(await s.getImage('k'), 'blob');
  assert.equal(await s.getImage('missing'), null);
});
