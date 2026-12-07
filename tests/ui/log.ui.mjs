import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startServer, openPhone } from './helpers.mjs';

let server, ph, p;
const day = 86400000;

before(async () => {
  server = await startServer(); ph = await openPhone({ acceptDownloads: true }); p = ph.page;
  await p.goto(server.url + '/index.html');
  await p.waitForSelector('[data-screen="home"]');
  await p.evaluate(async day => {
    const { openStore } = await import('/src/data/store.js'); const s = await openStore(), now = Date.now();
    const c = document.createElement('canvas'); c.width = 200; c.height = 150; const g = c.getContext('2d'); g.fillStyle = '#0c447c'; g.fillRect(0, 0, 200, 150);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg'));
    await s.putImage('photo:u', blob); await s.putImage('photo:u:thumb', blob);
    const oxy = { ndc: '00093035010', product: { name: 'Oxycodone tab', strength: '5 mg' } };
    const rec = (id, ts, count, extra = {}) => ({ clientId: id, ts, user: 'Brandon', count, memo: '', ndc: null, product: null, photoKey: null, pills: [], ...extra });
    await s.saveCount(rec('a', now - 3 * day, 82, oxy)); await s.saveCount(rec('b', now - 2 * day, 80, oxy)); await s.saveCount(rec('c', now - day, 60, { ...oxy, memo: 'recount, short' }));
    await s.saveCount(rec('u', now, 33, { photoKey: 'photo:u', width: 200, height: 150, pills: [{ x: 50, y: 50, doubtful: false }, { x: 120, y: 80, doubtful: true }] }));
    await s.putCatalog([{ ndc: '42858080101', name: 'Morphine ER', strength: '15 mg', form: '' }]);
  }, day);
  await p.getByRole('button', { name: /^Count log/ }).click();
  await p.waitForSelector('[data-screen="log"]');
});
after(async () => { await ph.browser.close(); await server.close(); });

test('counts are grouped by drug with history, and a big change is flagged', async () => {
  const groups = await p.locator('[data-group]').evaluateAll(els => els.map(e => [e.querySelector('h2').textContent.trim(), e.querySelectorAll('[data-row]').length]));
  assert.deepEqual(groups, [['Unlabeled counts', 1], ['Oxycodone tab 5 mg', 3]]);
  const flagged = await p.locator('[data-row].flag').evaluateAll(els => els.map(e => e.textContent));
  assert.equal(flagged.length, 1);
  assert.match(flagged[0], /60/); assert.match(flagged[0], /was 80/);
});

test('an unlabeled count opens with its dotted photo and can be assigned a drug', async () => {
  await p.locator('[data-group]').first().locator('[data-row]').click();
  await p.waitForSelector('[data-detail]');
  await p.waitForSelector('[data-detail] .dot');
  assert.equal(await p.locator('[data-detail] .dot').count(), 2);
  await p.getByLabel('Assign a drug').fill('morph');
  await p.getByRole('button', { name: /Morphine ER 15 mg/ }).click();
  await p.waitForFunction(() => /Morphine ER 15 mg/.test(document.querySelector('[data-detail] h1')?.textContent || ''));
  await p.getByRole('button', { name: 'Back' }).click();
  await p.waitForSelector('[data-group]');
  const names = await p.locator('[data-group] h2').allTextContents();
  assert.deepEqual(names.map(s => s.trim()), ['Morphine ER 15 mg', 'Oxycodone tab 5 mg']);
});

test('the spreadsheet export downloads a CSV of every count', async () => {
  await p.getByRole('button', { name: 'Export' }).click();
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Spreadsheet (CSV)' }).click()]);
  assert.match(dl.suggestedFilename(), /^night-rx-counts-\d{4}-\d{2}-\d{2}\.csv$/);
  const lines = readFileSync(await dl.path(), 'utf8').trim().split('\r\n');
  assert.equal(lines[0], 'Date,Time,Drug,NDC,Count,User,Memo');
  assert.equal(lines.length, 5);
  assert.match(lines[1], /,Morphine ER 15 mg,42858-0801-01,33,Brandon,$/);
  assert.ok(lines.some(l => l.endsWith(',Oxycodone tab 5 mg,00093-0350-10,60,Brandon,"recount, short"')));
});

test('the PDF export lays the counts out as a sheet with photos and opens the print dialog', async () => {
  await p.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; const r = document.getElementById('print-root'); window.__snap = { rows: r.querySelectorAll('tbody tr').length, head: [...r.querySelectorAll('thead th')].map(t => t.textContent), photos: r.querySelectorAll('img').length }; }; });
  if (!await p.getByRole('button', { name: 'PDF or print' }).isVisible()) await p.getByRole('button', { name: 'Export' }).click();
  await p.getByRole('button', { name: 'PDF or print' }).click();
  await p.waitForFunction(() => window.__printed === 1);
  assert.deepEqual(await p.evaluate(() => window.__snap), { rows: 4, head: ['Date', 'Time', 'Drug', 'NDC', 'Count', 'User', 'Memo'], photos: 1 });
});

test('a count can be deleted after a second confirming tap', async () => {
  await p.locator('[data-row]').first().click();
  await p.waitForSelector('[data-detail]');
  await p.getByRole('button', { name: 'Delete' }).click();
  assert.equal(await p.locator('[data-detail]').count(), 1, 'one tap must not delete');
  await p.getByRole('button', { name: 'Tap again to delete' }).click();
  await p.waitForSelector('[data-group]');
  assert.equal(await p.locator('[data-row]').count(), 3);
  assert.deepEqual(ph.errors, []);
});
