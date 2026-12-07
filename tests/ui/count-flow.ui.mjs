import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { startServer, openPhone } from './helpers.mjs';
import { fixturePath } from '../helpers/load-image.mjs';
const sharp = createRequire(import.meta.url)('/opt/npm-tools/node_modules/sharp');

let server, ph, p;
const bar = name => p.locator('nav[aria-label="Main"]').getByRole('button', { name, exact: true });
const countText = async () => Number(await p.locator('[data-count]').textContent());
async function shoot(file) {
  await bar('Count').click();
  await p.waitForSelector('[data-screen="camera"]');
  await p.setInputFiles('[data-photo-input]', file);
  await p.waitForSelector('[data-screen="result"]');
}

before(async () => {
  server = await startServer(); ph = await openPhone(); p = ph.page;
  await p.goto(server.url + '/index.html');
  await p.waitForSelector('[data-screen="home"]');
});
after(async () => { await ph.browser.close(); await server.close(); });

test('the camera screen prompts for a bottle or a tray and has shutter, help and photo picker', async () => {
  await bar('Count').click();
  await p.waitForSelector('[data-screen="camera"]');
  assert.ok(await p.getByText('Scan the bottle or count the pills').isVisible());
  for (const name of ['Take photo', 'Help', 'Choose a photo']) assert.ok(await p.getByRole('button', { name }).isVisible(), name);
  await bar('Home').click();
});

test('a tray photo is counted, dots can be removed and added, and the count is saved with its memo', async () => {
  await shoot(fixturePath('blue-cap.png'));
  await p.waitForSelector('[data-count-state="done"]', { timeout: 20000 });
  const n = await countText();
  assert.ok(Math.abs(n - 54) <= 1, `count ${n}`);
  assert.equal(await p.locator('.dot').count(), n);

  // tap a dot: it goes away
  const box = await p.locator('.dot').first().boundingBox();
  await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  assert.equal(await countText(), n - 1);
  assert.equal(await p.locator('.dot').count(), n - 1);
  // tap an empty corner of the photo: a dot appears
  const stage = await p.locator('[data-stage]').boundingBox();
  await p.touchscreen.tap(stage.x + stage.width - 12, stage.y + stage.height - 12);
  assert.equal(await countText(), n);
  assert.equal(await p.locator('.dot.manual').count(), 1);

  await p.getByLabel('Memo').fill('partial bottle');
  await p.getByRole('button', { name: 'Save count' }).evaluate(b => { b.click(); b.click(); });     // double tap
  await p.waitForSelector('[data-screen="home"]');
  assert.equal(await p.locator('.recent-item').count(), 1);
  assert.equal((await p.locator('.recent-item .n').textContent()).trim(), String(n));
  const saved = await p.evaluate(async () => { const { openStore } = await import('/src/data/store.js'); const all = await (await openStore()).listCounts(); return all.map(r => ({ count: r.count, memo: r.memo, pills: r.pills.length, hasPhoto: !!r.photoKey, ndc: r.ndc })); });
  assert.deepEqual(saved, [{ count: n, memo: 'partial bottle', pills: n, hasPhoto: true, ndc: null }]);
});

test('doubtful pills are ringed in amber', async () => {
  await shoot(fixturePath('purple-cap.png'));
  await p.waitForSelector('[data-count-state="done"]', { timeout: 20000 });
  assert.ok(await p.locator('.dot.doubt').count() > 0);
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.dot.doubt')).outlineColor), 'rgb(239, 159, 39)');
  assert.ok(await p.getByText(/to check/).isVisible());
  await bar('Home').click();
});

test('a dark photo asks for a retake instead of showing a count', async () => {
  const dark = join(tmpdir(), 'nightrx-dark.png');
  await sharp(fixturePath('white-round.png')).linear(0.25, 0).toFile(dark);
  await shoot(dark);
  await p.waitForSelector('[data-count-state="rejected"]', { timeout: 20000 });
  assert.ok(await p.getByText('This photo is too dark').isVisible());
  assert.equal(await p.locator('.dot').count(), 0);
  await p.getByRole('button', { name: 'Retake' }).click();
  await p.waitForSelector('[data-screen="camera"]');
  await bar('Home').click();
  assert.deepEqual(ph.errors, []);
});
