import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { startServer, openPhone } from './helpers.mjs';
import { fixturePath } from '../helpers/load-image.mjs';
import { renderBarcode } from '../helpers/barcode-image.mjs';
const sharp = createRequire(import.meta.url)('/opt/npm-tools/node_modules/sharp');

let server, ph, p, online = false;
const barcodeFile = join(tmpdir(), 'nightrx-upc.png');
const bar = name => p.locator('nav[aria-label="Main"]').getByRole('button', { name, exact: true });
const cors = { 'access-control-allow-origin': '*' };

before(async () => {
  const img = renderBarcode('300093350106', { module: 3, width: 600, height: 400 });
  await sharp(Buffer.from(img.data.buffer), { raw: { width: img.width, height: img.height, channels: 4 } }).png().toFile(barcodeFile);
  server = await startServer(); ph = await openPhone(); p = ph.page;
  await ph.context.route(/api\.fda\.gov|dailymed\.nlm\.nih\.gov/, async route => {
    const url = route.request().url();
    if (!online) return route.abort();
    if (url.includes('api.fda.gov')) return url.includes('00093-350-10') ? route.fulfill({ json: { results: [{ generic_name: 'Oxycodone Hydrochloride', dosage_form: 'TABLET', active_ingredients: [{ strength: '5 mg/1' }] }] }, headers: cors }) : route.fulfill({ status: 404, json: {}, headers: cors });
    if (url.includes('/spls.json')) return route.fulfill({ json: { data: url.includes('00093-350-10') ? [{ setid: 'abc' }] : [] }, headers: cors });
    if (url.includes('/media.json')) return route.fulfill({ json: { data: { media: [{ name: 'oxy-label.jpg', mime_type: 'image/jpeg', url: 'https://dailymed.nlm.nih.gov/dailymed/image.cfm?setid=abc&name=oxy-label.jpg' }] } }, headers: cors });
    return route.fulfill({ body: await sharp({ create: { width: 40, height: 50, channels: 3, background: '#cc8844' } }).jpeg().toBuffer(), contentType: 'image/jpeg', headers: cors });
  });
  await p.goto(server.url + '/index.html');
  await p.waitForSelector('[data-screen="home"]');
});
after(async () => { await ph.browser.close(); await server.close(); });

test('offline: an unknown barcode can be named by hand, and the count is saved under that drug', async () => {
  await bar('Count').click();
  await p.setInputFiles('[data-photo-input]', barcodeFile);
  const chip = p.locator('.scan-chip');
  await p.waitForFunction(() => /Not on your list/.test(document.querySelector('.scan-chip')?.textContent || ''));
  assert.equal(await p.locator('[data-screen="camera"]').count(), 1, 'a barcode photo must not be counted as a tray');
  await chip.getByRole('button', { name: 'Name this drug' }).click();
  await p.waitForSelector('[data-screen="product"]');
  await p.getByLabel('Drug name').fill('Oxycodone tab');
  await p.getByLabel('Strength').fill('5 mg');
  await p.getByRole('button', { name: 'Save drug' }).click();
  await p.waitForSelector('[data-screen="camera"]');
  assert.match(await p.locator('.scan-chip').textContent(), /Oxycodone tab 5 mg/);
  await p.setInputFiles('[data-photo-input]', fixturePath('white-oval.png'));
  await p.waitForSelector('[data-count-state="done"]', { timeout: 20000 });
  assert.match(await p.locator('.product').textContent(), /Oxycodone tab 5 mg/);
  await p.getByRole('button', { name: 'Save count' }).click();
  await p.waitForSelector('[data-screen="home"]');
  const rec = await p.evaluate(async () => { const { openStore } = await import('/src/data/store.js'); return (await (await openStore()).listCounts())[0]; });
  assert.equal(rec.product.name, 'Oxycodone tab');
  assert.equal(rec.upc, '300093350106');
  assert.ok(rec.ndc);
});

test('the same bottle is recognised next time and shows its last count', async () => {
  await bar('Count').click();
  await p.setInputFiles('[data-photo-input]', barcodeFile);
  await p.waitForFunction(() => /Oxycodone tab 5 mg/.test(document.querySelector('.scan-chip')?.textContent || ''));
  await p.setInputFiles('[data-photo-input]', fixturePath('white-oval.png'));
  await p.waitForSelector('[data-count-state="done"]', { timeout: 20000 });
  assert.match(await p.locator('.product').textContent(), /Last count 4[567]/);
  await bar('Home').click();
});

test('online: an unknown barcode is looked up, and the bottle image is fetched once and kept', async () => {
  await p.evaluate(async () => { const { openStore } = await import('/src/data/store.js'); const s = await openStore(); for (const r of await s.listCounts()) await s.deleteCount(r.id); await new Promise(r => { const q = indexedDB.deleteDatabase('night-rx'); q.onsuccess = q.onerror = q.onblocked = r; }); });
  await p.reload(); await p.waitForSelector('[data-screen="home"]');
  online = true;
  await bar('Count').click();
  await p.setInputFiles('[data-photo-input]', barcodeFile);
  await p.waitForFunction(() => /Oxycodone Hydrochloride 5 mg/.test(document.querySelector('.scan-chip')?.textContent || ''));
  await p.setInputFiles('[data-photo-input]', fixturePath('white-oval.png'));
  await p.waitForSelector('[data-count-state="done"]', { timeout: 20000 });
  await p.waitForSelector('[data-bottle] img');
  online = false;
  const cached = await p.evaluate(async () => { const { openStore } = await import('/src/data/store.js'); const b = await (await openStore()).getImage('bottle:00093035010'); return b && b.size > 0; });
  assert.equal(cached, true);
  await bar('Home').click();
  assert.deepEqual(ph.errors.filter(e => !/net::ERR_FAILED|Failed to load resource/.test(e)), []);
});
