import { test } from 'node:test';
import assert from 'node:assert/strict';
import { troughTimes, nomogramCell, adjustRows, loadingDose } from '../src/calc/vanc.js';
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
  assert.match(adjustRows(V, 7)[0].text, /5-10/);
  assert.deepEqual(adjustRows(V, 40), []);
  assert.equal(loadingDose(V, 60).dose, '1.5 g');
});

test('a trough exactly on a shared range endpoint shows both rows; ">" rows exclude their endpoint', () => {
  const V2 = { ...V, adjust: [{ min: 15, max: 20, text: 'A 15-20' }, { min: 20, max: 25, text: 'B 20-25' }, { min: 25, max: 30, text: 'C 25-30' }, { min: 30, max: 1000, minExclusive: true, text: 'D >30' }] };
  assert.deepEqual(adjustRows(V2, 20).map(r => r.text), ['A 15-20', 'B 20-25']);
  assert.deepEqual(adjustRows(V2, 30).map(r => r.text), ['C 25-30']);
  assert.deepEqual(adjustRows(V2, 30.1).map(r => r.text), ['D >30']);
});

test('above 120 kg the protocol text shows, and every applicable note shows', () => {
  assert.equal(nomogramCell(V, '10-20', 120.5, 45).dose, null);
  const both = nomogramCell(V, '10-20', 130, 20).note;
  assert.match(both, /over 120 kg/i); assert.match(both, /under 30/i);
});

test('trough timing follows the clock across a daylight-saving change', () => {
  const tz = process.env.TZ; process.env.TZ = 'America/New_York';
  try {
    const first = new Date(2026, 2, 7, 22, 0).getTime();           // Mar 7 22:00, clocks spring forward Mar 8
    const t = troughTimes(first, 12), d = new Date(t.trough);
    assert.equal(d.getDate(), 9); assert.equal(d.getHours(), 9); assert.equal(d.getMinutes(), 30);
  } finally { process.env.TZ = tz; if (tz === undefined) delete process.env.TZ; }
});
