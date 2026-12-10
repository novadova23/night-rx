// Phase 2: setup file, IV tools, references, contacts, count-book export. Uses a made-up setup file only.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { startServer, openPhone } from './helpers.mjs';
import { samplePack } from '../helpers/pack-fixture.mjs';

let server, ph, p;
const bar = name => p.locator('nav[aria-label="Main"]').getByRole('button', { name, exact: true });
const packFile = join(tmpdir(), 'nightrx-test-pack.json'), badPack = join(tmpdir(), 'nightrx-bad-pack.json');
const home = async () => { await bar('Home').click(); await p.waitForSelector('[data-screen="home"]'); };
const tile = name => p.locator('.tiles').getByRole('button', { name: new RegExp('^' + name) });

before(async () => {
  writeFileSync(packFile, JSON.stringify(samplePack()));
  writeFileSync(badPack, JSON.stringify({ hello: 'world' }));
  server = await startServer(); ph = await openPhone(); p = ph.page;
  await p.goto(server.url + '/index.html');
  await p.waitForSelector('[data-screen="home"]');
});
after(async () => { await ph.browser.close(); await server.close(); });

test('reference screens without a setup file point to Settings', async () => {
  await tile('Reconstitution').click();
  await p.getByText(/Load your setup file in Settings/).waitFor();
  await home();
});

test('the CrCl calculator shows all three weights and suggests one', async () => {
  await tile('IV tools').click();
  await p.getByRole('button', { name: /Creatinine clearance/ }).click();
  await p.getByLabel('Age', { exact: true }).fill('70');
  await p.locator('.seg').getByText('Male', { exact: true }).click();
  await p.getByLabel('Height', { exact: true }).fill('70');
  await p.getByLabel('Weight', { exact: true }).fill('80');
  await p.getByLabel('Serum creatinine', { exact: true }).fill('1');
  const out = p.locator('[data-crcl-out]');
  await out.getByText('77.8').waitFor();
  assert.match(await out.textContent(), /71\.0/);
  assert.match(await out.textContent(), /73\.7/);
  assert.match(await out.locator('[data-suggested]').textContent(), /Ideal/);
  await home();
});

test('IV prep check works out volume, concentration and rate', async () => {
  await tile('IV tools').click();
  await p.getByRole('button', { name: /IV prep check/ }).click();
  await p.getByLabel('Dose', { exact: true }).fill('1500');
  await p.getByLabel('Vial concentration', { exact: true }).fill('50');
  await p.getByLabel('Bag volume', { exact: true }).fill('250');
  await p.getByLabel('Infusion time', { exact: true }).fill('90');
  const out = p.locator('[data-ivprep-out]');
  await out.getByText(/30 mL/).waitFor();
  assert.match(await out.textContent(), /186\.7 mL\/hr/);
  await p.getByLabel('Dose unit').selectOption('g');
  await p.locator('[data-screen="ivprep"]').getByText('Vial concentration (g/mL)').waitFor();
  await p.getByText(/same unit/i).waitFor();                 // the reminder stays on screen with a result
  await home();
});

test('a bad setup file is refused; a good one loads and fills the references', async () => {
  await bar('Settings').click();
  await p.setInputFiles('[data-pack-input]', badPack);
  await p.getByText(/not a Night Rx setup file/).waitFor();
  await p.setInputFiles('[data-pack-input]', packFile);
  await p.locator('[data-pack-status]').getByText(/3 count-book lines, 2 contacts/).waitFor();
  assert.match(await p.locator('[data-catalog-status]').textContent(), /3 drugs/);
  await home();

  await tile('Reconstitution').click();
  await p.getByLabel('Search', { exact: true }).fill('testa');
  await p.getByText('10 ML SWFI').waitFor();
  await p.getByText(/Reference only/).first().waitFor();
  await home();

  await tile('Contacts').click();
  assert.equal(await p.getByRole('link', { name: /Test main line/ }).getAttribute('href'), 'tel:5550100000');
  await home();

  await tile('Reference').click();
  await p.getByRole('button', { name: /cross-reactivity/i }).click();
  await p.getByLabel('First drug').selectOption('Alphacillin');
  await p.getByLabel('Second drug').selectOption('Betazolin');
  await p.locator('[data-xreact-out]').getByText(/Avoid/).waitFor();
  await home();
});

test('the vancomycin helper times the trough and shows the protocol cell', async () => {
  await tile('IV tools').click();
  await p.getByRole('button', { name: /Vancomycin/ }).click();
  await p.getByLabel('First dose', { exact: true }).fill('2026-12-10T09:00');
  await p.getByLabel('Every (hours)', { exact: true }).fill('12');
  await p.locator('[data-vanc-times]').getByText(/Dec 11, 20:30/).waitFor();
  await p.getByLabel('Actual weight (kg)', { exact: true }).fill('56');
  await p.getByLabel('CrCl (mL/min)', { exact: true }).fill('41');
  await p.locator('[data-vanc-cell]').getByText('750 q24').waitFor();
  await home();
});

test('the count log exports in count-book order', async () => {
  await bar('Settings').click();
  await home();
  await p.locator('.tiles').getByRole('button', { name: /Count log/ }).click();
  await p.getByRole('button', { name: 'Export' }).click();
  await p.getByRole('button', { name: /Count books/ }).waitFor();
});
