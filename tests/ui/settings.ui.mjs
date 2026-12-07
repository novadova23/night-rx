import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startServer, openPhone } from './helpers.mjs';
import { fixturePath } from '../helpers/load-image.mjs';
import { renderBarcode } from '../helpers/barcode-image.mjs';
const sharp = createRequire(import.meta.url)('/opt/npm-tools/node_modules/sharp');

let server, ph, p;
const bar = name => p.locator('nav[aria-label="Main"]').getByRole('button', { name, exact: true });
const barcodeFile = join(tmpdir(), 'nightrx-upc2.png'), csvFile = join(tmpdir(), 'nightrx-list.csv'), badCsv = join(tmpdir(), 'nightrx-bad.csv');

before(async () => {
  const img = renderBarcode('300093350106', { module: 3, width: 600, height: 400 });
  await sharp(Buffer.from(img.data.buffer), { raw: { width: img.width, height: img.height, channels: 4 } }).png().toFile(barcodeFile);
  writeFileSync(csvFile, 'Drug,Strength,NDC\r\nOxycodone IR,5 mg,00093-0350-10\r\nMorphine ER,15 mg,42858-0801-01\r\n');
  writeFileSync(badCsv, 'Drug,Count\r\nOxycodone,5\r\n');
  server = await startServer(); ph = await openPhone(); p = ph.page;
  await ph.context.route(/api\.fda\.gov|dailymed\.nlm\.nih\.gov/, r => r.abort());
  await p.addInitScript(() => { const orig = Worker.prototype.postMessage; window.__opts = []; Worker.prototype.postMessage = function (m, t) { if (m && m.opts) window.__opts.push(m.opts); return orig.call(this, m, t); }; });
  await p.goto(server.url + '/index.html');
  await p.waitForSelector('[data-screen="home"]');
});
after(async () => { await ph.browser.close(); await server.close(); });

test('name, dot colour, dot size and the tray-only switch are saved and used by the next count', async () => {
  await bar('Settings').click();
  await p.waitForSelector('[data-screen="settings"]');
  assert.equal(await p.getByLabel('Only count pills on the tray').isChecked(), true);
  await p.getByLabel('Your name').fill('Brandon');
  await p.getByRole('radio', { name: 'Yellow' }).check();
  await p.getByLabel('Dot size').fill('1');
  await p.getByLabel('Only count pills on the tray').uncheck();
  await p.waitForFunction(async () => { const { openStore } = await import('/src/data/store.js'); const s = await (await openStore()).getSettings(); return s.user === 'Brandon' && s.dotColor === 'yellow' && s.dotSize === 1 && s.trayOnly === false; });

  await bar('Count').click();
  await p.setInputFiles('[data-photo-input]', fixturePath('white-oval.png'));
  await p.waitForSelector('[data-count-state="done"]', { timeout: 20000 });
  const dot = await p.locator('.dot').first().evaluate(d => ({ color: getComputedStyle(d).backgroundColor, w: d.getBoundingClientRect().width }));
  assert.equal(dot.color, 'rgb(255, 210, 63)');
  assert.ok(dot.w >= 20, `dot width ${dot.w}`);
  assert.equal(await p.evaluate(() => window.__opts.at(-1).trayOnly), false);
  assert.match(await p.locator('.tally').textContent(), /Brandon/);
  await p.getByRole('button', { name: 'Save count' }).click();
  await p.waitForSelector('[data-screen="home"]');
  assert.equal(await p.evaluate(async () => { const { openStore } = await import('/src/data/store.js'); return (await (await openStore()).listCounts())[0].user; }), 'Brandon');
});

test('importing the count sheet makes later scans match, and a sheet with no NDC column is refused with a reason', async () => {
  await bar('Settings').click();
  await p.setInputFiles('[data-catalog-input]', badCsv);
  await p.waitForFunction(() => /No NDC column/.test(document.getElementById('toast').textContent));
  await p.setInputFiles('[data-catalog-input]', csvFile);
  await p.waitForFunction(() => /2 drugs on your list/.test(document.querySelector('[data-catalog-status]')?.textContent || ''));
  await bar('Count').click();
  await p.setInputFiles('[data-photo-input]', barcodeFile);
  await p.waitForFunction(() => /Oxycodone IR 5 mg/.test(document.querySelector('.scan-chip')?.textContent || ''));
  await bar('Home').click();
  assert.deepEqual(ph.errors.filter(e => !/net::ERR_FAILED|Failed to load resource/.test(e)), []);
});
