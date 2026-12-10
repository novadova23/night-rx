import { test } from 'node:test';
import assert from 'node:assert/strict';
import { troughTimes, nomogramCell, adjustRow, loadingDose } from '../src/calc/vanc.js';
import { samplePack } from './helpers/pack-fixture.mjs';

const V = samplePack().vanc;

test('trough is due 30 minutes before the 4th dose', () => {
  const first = new Date(2026, 11, 10, 9, 0).getTime();
  const t = troughTimes(first, 12);
  assert.equal(new Date(t.fourthDose).getHours(), 21);                 // 9 am + 3 x 12 h = 9 pm next day
  assert.equal(new Date(t.fourthDose).getDate(), 11);
  assert.equal(t.trough, t.fourthDose - 30 * 60000);
  assert.equal(t.repeat, t.trough + 3 * 24 * 3600000);                 // repeat in 3 days if at goal
});

test('nomogram cell by weight band and CrCl band', () => {
  assert.equal(nomogramCell(V, '10-20', 52, 45).dose, '500 q24');    // 52 kg -> 50 row; CrCl 45 -> 40-49
  assert.equal(nomogramCell(V, '10-20', 56, 41).dose, '750 q24');
});

test('outside the nomogram, the protocol text is returned instead of a nearest guess', () => {
  assert.match(nomogramCell(V, '10-20', 45, 45).note, /under 50 kg/i);
  assert.match(nomogramCell(V, '10-20', 130, 45).note, /over 120 kg/i);
  assert.match(nomogramCell(V, '10-20', 60, 20).note, /under 30/i);
  assert.equal(nomogramCell(V, '10-20', 45, 45).dose, null);
});

test('adjustment row for a trough value, and the loading dose band', () => {
  assert.match(adjustRow(V, 7).text, /5-10/);
  assert.equal(adjustRow(V, 40), null);
  assert.equal(loadingDose(V, 60).dose, '1.5 g');
});
