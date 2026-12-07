// Behaviours added after the whole-branch review.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { startServer, openPhone } from './helpers.mjs';
import { fixturePath } from '../helpers/load-image.mjs';
import { renderBarcode } from '../helpers/barcode-image.mjs';
const sharp = createRequire(import.meta.url)('/opt/npm-tools/node_modules/sharp');

let server, ph, p;
const bar = name => p.locator('nav[aria-label="Main"]').getByRole('button', { name, exact: true });
const tmp = n => join(tmpdir(), 'nightrx-rev-' + n);
const count = async () => Number(await p.locator('[data-count]').textContent());
async function shoot(file) { await bar('Count').click(); await p.waitForSelector('[data-screen="camera"]'); await p.setInputFiles('[data-photo-input]', file); }

before(async () => {
  const bc = renderBarcode('300093350106', { module: 3, width: 600, height: 400 });
  const bcPng = await sharp(Buffer.from(bc.data.buffer), { raw: { width: bc.width, height: bc.height, channels: 4 } }).png().toBuffer();
  await sharp(bcPng).toFile(tmp('upc.png'));
  await sharp(fixturePath('white-oval.png')).composite([{ input: await sharp(bcPng).resize(330).toBuffer(), left: 10, top: 20 }]).toFile(tmp('tray-and-bottle.png'));
  await sharp(fixturePath('white-round.png')).linear(0.25, 0).toFile(tmp('dark.png'));
  await sharp(fixturePath('white-round.png')).recomb([[1.07, 0, 0], [0, 1, 0], [0, 0, 0.93]]).toFile(tmp('warm.png'));
  server = await startServer(); ph = await openPhone(); p = ph.page;
  await ph.context.route(/api\.fda\.gov|dailymed\.nlm\.nih\.gov/, r => r.abort());
  await p.addInitScript(() => {
    window.__gum = 0; window.__streams = []; window.__bitmaps = 0; window.__persist = 0;
    const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async c => { window.__gum++; const s = await g(c); window.__streams.push(s); return s; };
    const cib = window.createImageBitmap; window.createImageBitmap = (...a) => { window.__bitmaps++; return cib(...a); };
    if (navigator.storage) { const per = navigator.storage.persist?.bind(navigator.storage); navigator.storage.persist = async () => { window.__persist++; return per ? per() : false; }; }
  });
  await p.goto(server.url + '/index.html');
  await p.waitForSelector('[data-screen="home"]');
});
after(async () => { await ph.browser.close(); await server.close(); });

test('the app asks the browser to keep its data and, in a browser tab, says to add it to the Home Screen', async () => {
  assert.equal(await p.evaluate(() => window.__persist), 1);
  assert.ok(await p.getByText(/Add to Home Screen/).isVisible());
});

test('a tap right beside a dot adds a dot instead of removing the neighbour', async () => {
  await shoot(fixturePath('blue-cap.png'));
  await p.waitForSelector('[data-count-state="done"]', { timeout: 20000 });
  const n = await count();
  const spot = await p.evaluate(() => { const ds = [...document.querySelectorAll('.dot')].map(d => { const b = d.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width }; });
    for (const d of ds) { const x = d.x + d.w * 0.9, y = d.y; if (ds.every(o => o === d || Math.hypot(o.x - x, o.y - y) > o.w * 1.2)) return { x, y }; } return null; });
  assert.ok(spot, 'no suitable dot found');
  await p.touchscreen.tap(spot.x, spot.y);
  assert.equal(await count(), n + 1);
});

test('leaving an unsaved count needs a second tap', async () => {
  await bar('Home').click();
  assert.equal(await p.locator('[data-screen="result"]').count(), 1, 'first tap must not discard the count');
  assert.match(await p.locator('#toast').textContent(), /not saved/i);
  await bar('Home').click();
  await p.waitForSelector('[data-screen="home"]');
});

test('each photo is decoded once, and leaving quickly never leaves a camera running', async () => {
  await p.evaluate(() => { window.__bitmaps = 0; });
  await shoot(fixturePath('white-oval.png'));
  await p.waitForSelector('[data-count-state="done"]', { timeout: 20000 });
  assert.equal(await p.evaluate(() => window.__bitmaps), 1);
  await bar('Home').click(); await bar('Home').click();
  await p.waitForSelector('[data-screen="home"]');
  // rapid switching while screens are still loading
  await bar('Count').click(); bar('Settings').click(); await bar('Count').click(); await bar('Home').click();
  await p.waitForSelector('[data-screen="home"]');
  await p.waitForTimeout(700);
  assert.deepEqual(await p.evaluate(() => window.__streams.flatMap(s => s.getTracks().map(t => t.readyState)).filter(s => s !== 'ended')), []);
});

test('the camera restarts when the app comes back to the foreground', async () => {
  await bar('Count').click();
  await p.waitForSelector('[data-screen="camera"]');
  await p.waitForFunction(() => window.__streams.some(s => s.active));
  const before = await p.evaluate(() => window.__gum);
  await p.evaluate(() => { for (const s of window.__streams) for (const t of s.getTracks()) { t.stop(); t.dispatchEvent(new Event('ended')); } document.dispatchEvent(new Event('visibilitychange')); });
  await p.waitForFunction(b => window.__gum > b && window.__streams.at(-1).active, before);
  await bar('Home').click();
});

test('a tray photo with the bottle in frame is counted and filed under that bottle', async () => {
  await shoot(tmp('tray-and-bottle.png'));
  await p.waitForSelector('[data-count-state="done"]', { timeout: 20000 });
  assert.ok(Math.abs(await count() - 46) <= 2);
  assert.match(await p.locator('.product').textContent(), /NDC/);
  await bar('Home').click(); await bar('Home').click();
});

test('scanning the same bottle twice says so instead of doing nothing', async () => {
  await shoot(tmp('upc.png'));
  await p.waitForFunction(() => /Not on your list/.test(document.querySelector('.scan-chip')?.textContent || ''));
  await p.setInputFiles('[data-photo-input]', tmp('upc.png'));
  await p.waitForFunction(() => /already scanned/i.test(document.getElementById('toast').textContent));
  await bar('Home').click();
});

test('unusual lighting shows a "check carefully" banner', async () => {
  await shoot(tmp('warm.png'));
  await p.waitForSelector('[data-count-state="done"]', { timeout: 20000 });
  assert.ok(await p.locator('[data-uncertain]').isVisible());
  assert.match(await p.locator('[data-uncertain]').textContent(), /Check every dot/);
  await bar('Home').click(); await bar('Home').click();
});

test('"Count anyway" on a dark photo keeps a warning on screen and on the saved record', async () => {
  await shoot(tmp('dark.png'));
  await p.waitForSelector('[data-count-state="rejected"]', { timeout: 20000 });
  await p.getByRole('button', { name: 'Count anyway' }).click();
  await p.waitForSelector('[data-count-state="done"]', { timeout: 20000 });
  assert.match(await p.locator('[data-uncertain]').textContent(), /too dark/i);
  await p.getByRole('button', { name: 'Save count' }).click();
  await p.waitForSelector('[data-screen="home"]');
  const rec = await p.evaluate(async () => { const { openStore } = await import('/src/data/store.js'); return (await (await openStore()).listCounts())[0]; });
  assert.equal(rec.forced, 'dark');
  await p.getByRole('button', { name: /^Count log/ }).click();
  await p.waitForSelector('[data-row]');
  assert.match(await p.locator('[data-row]').first().textContent(), /dark photo/);
  assert.deepEqual(ph.errors.filter(e => !/net::ERR_FAILED|Failed to load resource/.test(e)), []);
});

test('when the phone blocks the live preview from starting, a tap starts it', async () => {
  const pg = await ph.context.newPage();
  await pg.addInitScript(() => {
    window.__plays = 0;
    const real = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { window.__plays++; return window.__plays === 1 ? Promise.reject(new DOMException('needs a tap', 'NotAllowedError')) : real.call(this); };
  });
  await pg.goto(server.url + '/index.html');
  await pg.waitForSelector('[data-screen="home"]');
  await pg.locator('nav[aria-label="Main"]').getByRole('button', { name: 'Count', exact: true }).click();
  const btn = pg.getByRole('button', { name: /Tap to start the camera/ });
  await btn.waitFor({ timeout: 5000 });
  await pg.waitForTimeout(400);                                   // let the screen finish sliding in
  const r = await btn.boundingBox();
  await pg.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
  await pg.waitForFunction(() => { const v = document.querySelector('video'); return v && !v.paused && v.videoWidth > 0; });
  await btn.waitFor({ state: 'hidden', timeout: 3000 });
  await pg.close();
});

test('the live preview is painted onto a canvas, so it shows even where the phone leaves the video box black', async () => {
  const pg = await ph.context.newPage();
  await pg.goto(server.url + '/index.html');
  await pg.waitForSelector('[data-screen="home"]');
  await pg.locator('nav[aria-label="Main"]').getByRole('button', { name: 'Count', exact: true }).click();
  await pg.waitForFunction(() => {
    const c = document.querySelector('canvas.cam-live');
    if (!c || !c.width) return false;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let lit = 0; for (let i = 0; i < d.length; i += 400) if (d[i] + d[i + 1] + d[i + 2] > 60) lit++;
    return lit > 50;
  }, null, { timeout: 8000 });
  await pg.close();
});

test('Settings shows which version of the app is running, so an update can be confirmed', async () => {
  const { readFileSync } = await import('node:fs');
  const v = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8').match(/const VERSION = '([^']+)'/)[1];
  const pg = await ph.context.newPage();
  await pg.goto(server.url + '/index.html');
  await pg.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 8000 }).catch(() => {});
  await pg.waitForSelector('[data-screen="home"]');
  await pg.locator('nav[aria-label="Main"]').getByRole('button', { name: 'Settings', exact: true }).click();
  await pg.waitForFunction(t => document.querySelector('[data-version]')?.textContent.includes(t), v.slice(0, 6), { timeout: 8000 });
  await pg.close();
});
