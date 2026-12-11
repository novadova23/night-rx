// Live count mode: the fake camera plays a tray photo (white-oval, 46 tablets).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer, openPhone } from './helpers.mjs';
import { fixturePath } from '../helpers/load-image.mjs';

let server, ph, p;
const video = join(tmpdir(), 'nightrx-live-white-oval.y4m');
const countBtn = () => p.locator('nav[aria-label="Main"]').getByRole('button', { name: 'Count', exact: true });

before(async () => {
  // portrait 1080x1440 clip, 2 s, from the fixture photo
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', fixturePath('white-oval.png'), '-t', '2', '-vf', 'scale=1080:1440:force_original_aspect_ratio=decrease,pad=1080:1440:(ow-iw)/2:(oh-ih)/2', '-pix_fmt', 'yuv420p', video]);
  server = await startServer(); ph = await openPhone({ fakeVideo: video }); p = ph.page;
  await p.goto(server.url + '/index.html');
  await p.waitForSelector('[data-screen="home"]');
});
after(async () => { await ph.browser.close(); await server.close(); });

test('Count opens in Photo mode by default, with no live count', async () => {
  await countBtn().click();
  await p.waitForSelector('[data-screen="camera"]');
  assert.equal(await p.getByRole('radio', { name: 'Photo' }).isChecked(), true);
  assert.equal(await p.locator('[data-live-count]').isVisible(), false);
});

test('Live shows a running count close to the truth, with dots', async () => {
  await p.locator('.mode-seg').getByText('Live', { exact: true }).click();
  const badge = p.locator('[data-live-count]');
  await p.waitForFunction(() => { const n = Number(document.querySelector('[data-live-count] [data-n]')?.textContent); return n >= 43 && n <= 49; }, null, { timeout: 20000 });
  const dots = await p.evaluate(() => Number(document.querySelector('[data-live-count]').dataset.dots));
  assert.ok(dots >= 43 && dots <= 49, `dots ${dots}`);
  assert.equal(await badge.isVisible(), true);
});

test('the Live choice is remembered when Count is opened again', async () => {
  await p.locator('nav[aria-label="Main"]').getByRole('button', { name: 'Home', exact: true }).click();
  await p.waitForSelector('[data-screen="home"]');
  await countBtn().click();
  await p.waitForSelector('[data-screen="camera"]');
  assert.equal(await p.getByRole('radio', { name: 'Live' }).isChecked(), true);
});

test('the shutter in Live goes to the normal result screen', async () => {
  await p.getByRole('button', { name: 'Take photo' }).click();
  await p.waitForSelector('[data-screen="result"]', { timeout: 15000 });
  await p.locator('.tally').waitFor();
});

test('when the camera stops, the live count and dots clear instead of showing an old number', async () => {
  await p.locator('nav[aria-label="Main"]').getByRole('button', { name: 'Home', exact: true }).click();
  await p.waitForSelector('[data-screen="home"]');
  await countBtn().click();                                        // opens in Live (remembered)
  await p.waitForFunction(() => Number(document.querySelector('[data-live-count]')?.dataset.dots) > 0, null, { timeout: 20000 });
  await p.evaluate(() => document.querySelector('video').srcObject.getTracks().forEach(t => t.stop()));
  await p.waitForFunction(() => document.querySelector('[data-live-count] [data-n]').textContent === '–' && document.querySelector('[data-live-count]').dataset.dots === '0', null, { timeout: 3000 });
});

test('if live counting fails, the count shows a dash and the preview keeps running', async () => {
  const pg = await ph.context.newPage();
  await pg.addInitScript(() => {
    // a worker that always fails
    window.Worker = class { constructor() { setTimeout(() => this.onerror && this.onerror(new ErrorEvent('error', { message: 'boom' })), 50); } postMessage(m) { setTimeout(() => this.onmessage && this.onmessage({ data: { type: 'error', id: m.id, message: 'boom' } }), 20); } terminate() {} };
    window.__workers = 0; const W = window.Worker; window.Worker = class extends W { constructor(...a) { super(...a); window.__workers++; } };
  });
  await pg.goto(server.url + '/index.html');
  await pg.waitForSelector('[data-screen="home"]');
  await pg.locator('nav[aria-label="Main"]').getByRole('button', { name: 'Count', exact: true }).click();
  await pg.waitForTimeout(2500);
  assert.equal(await pg.locator('[data-live-count] [data-n]').textContent(), '–');
  assert.ok(await pg.evaluate(() => window.__workers) <= 3, 'a failing worker is not restarted forever');
  await pg.close();
});
