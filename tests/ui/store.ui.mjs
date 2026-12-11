import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, openPhone } from './helpers.mjs';

let server, ph;
before(async () => { server = await startServer(); ph = await openPhone(); await ph.page.goto(server.url + '/tests/ui/blank.html'); });
after(async () => { await ph.browser.close(); await server.close(); });

test('IndexedDB store: save, dedupe, filter, update, settings, images survive a reload', async () => {
  const out = await ph.page.evaluate(async () => {
    const { openStore } = await import('/src/data/store.js');
    const s = await openStore();
    const rec = (o) => ({ clientId: o.clientId, ts: o.ts, user: 'B', count: o.count, memo: '', ndc: o.ndc || null, product: null, photoKey: null, pills: [] });
    await Promise.all([s.saveCount(rec({ clientId: 'a', ts: 1, count: 1 })), s.saveCount(rec({ clientId: 'a', ts: 1, count: 1 }))]);
    await s.saveCount(rec({ clientId: 'b', ts: 2, count: 2, ndc: '00093035010' }));
    await s.updateCount('a', { memo: 'recount' });
    await s.putSettings({ dotColor: 'yellow' });
    await s.putImage('k', new Blob(['hi'], { type: 'text/plain' }));
    await s.putCatalog([{ ndc: '1', name: 'A', strength: '', form: '' }]);
    return true;
  });
  assert.equal(out, true);
  await ph.page.reload();
  const got = await ph.page.evaluate(async () => {
    const { openStore } = await import('/src/data/store.js');
    const s = await openStore();
    const all = await s.listCounts(), img = await s.getImage('k');
    return { order: all.map(r => r.id), memo: all.find(r => r.id === 'a').memo, byNdc: (await s.listCounts({ ndc: '00093035010' })).length,
      settings: await s.getSettings(), img: await img.text(), missing: await s.getImage('zz'), catalog: (await s.getCatalog()).length, noProduct: await s.getProduct('x') };
  });
  assert.deepEqual(got, { order: ['b', 'a'], memo: 'recount', byNdc: 1, settings: { user: '', dotColor: 'yellow', dotSize: 0.5, trayOnly: true, contacts: [], countMode: 'photo' }, img: 'hi', missing: null, catalog: 1, noProduct: null });
  assert.deepEqual(ph.errors, []);
});
