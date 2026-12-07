import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, openPhone } from './helpers.mjs';

let server, ph, requests = [];
before(async () => {
  server = await startServer(); ph = await openPhone();
  ph.page.on('request', r => requests.push(r.url()));
  await ph.page.goto(server.url + '/index.html');
  await ph.page.waitForSelector('[data-screen="home"]');
});
after(async () => { await ph.browser.close(); await server.close(); });

test('home shows the tiles, the recent strip and the bottom bar', async () => {
  const p = ph.page;
  for (const label of ['IV tools', 'Reconstitution', 'Reference', 'Contacts', 'Count log']) assert.ok(await p.getByRole('button', { name: new RegExp('^' + label) }).isVisible(), label);
  assert.ok(await p.locator('[data-recent]').isVisible());
  const bar = p.locator('nav[aria-label="Main"]');
  for (const label of ['Home', 'Count', 'Settings']) assert.ok(await bar.getByRole('button', { name: label, exact: true }).isVisible(), label);
  assert.equal(await p.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(20, 20, 20)');
});

test('the Count button opens the camera with a forward transition, Home goes back', async () => {
  const p = ph.page;
  await p.locator('nav[aria-label="Main"]').getByRole('button', { name: 'Count', exact: true }).click();
  await p.waitForSelector('[data-screen="camera"]');
  assert.equal(await p.locator('#screen').getAttribute('data-transition'), 'forward');
  await p.locator('nav[aria-label="Main"]').getByRole('button', { name: 'Home', exact: true }).click();
  await p.waitForSelector('[data-screen="home"]');
  assert.equal(await p.locator('#screen').getAttribute('data-transition'), 'back');
});

test('tap targets are at least 44 px tall', async () => {
  const small = await ph.page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 44).map(b => b.textContent.trim()));
  assert.deepEqual(small, []);
});

test('after one load the app works offline and makes no requests to other origins', async () => {
  const p = ph.page;
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForFunction(() => document.querySelector('[data-offline-badge]')?.textContent.includes('Offline ready'));
  await ph.context.setOffline(true);
  await p.reload();
  await p.waitForSelector('[data-screen="home"]');
  assert.ok(await p.getByRole('button', { name: /^Count log/ }).isVisible());
  await ph.context.setOffline(false);
  assert.deepEqual(requests.filter(u => !u.startsWith(server.url) && !u.startsWith('data:') && !u.startsWith('blob:')), []);
  assert.deepEqual(ph.errors, []);
});

test('the manifest names the app and its icons exist', async () => {
  const m = await (await fetch(server.url + '/manifest.webmanifest')).json();
  assert.equal(m.display, 'standalone');
  assert.equal(m.background_color, '#141414');
  for (const icon of m.icons) assert.equal((await fetch(server.url + '/' + icon.src)).status, 200, icon.src);
});
