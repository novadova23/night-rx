import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ivPrep } from '../src/calc/ivprep.js';

test('volume to draw, final concentration and rate from infusion time', () => {
  const r = ivPrep({ dose: 1500, vialConc: 50, bagVolume: 250, minutes: 90 });
  assert.equal(r.drawMl, 30);
  assert.equal(r.totalMl, 280);
  assert.ok(Math.abs(r.finalConc - 1500 / 280) < 1e-9);
  assert.ok(Math.abs(r.rateMlHr - 280 / 1.5) < 1e-9);
});

test('infusion time from a rate', () => {
  const r = ivPrep({ dose: 1000, vialConc: 100, bagVolume: 100, rate: 220 });
  assert.equal(r.totalMl, 110);
  assert.equal(r.minutes, 30);
});

test('the drug volume can be counted in the bag (no overfill added) when asked', () => {
  assert.equal(ivPrep({ dose: 500, vialConc: 50, bagVolume: 100, includeDrugVolume: false }).totalMl, 100);
});

test('nonsense inputs return null', () => {
  assert.equal(ivPrep({ dose: 0, vialConc: 50 }), null);
  assert.equal(ivPrep({ dose: 10, vialConc: 0 }), null);
});
