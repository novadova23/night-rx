import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crcl, toKg, toIn, toMgDl } from '../src/calc/crcl.js';

const near = (a, b, tol = 0.1) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('Cockcroft-Gault with actual, ideal and adjusted weight', () => {
  const r = crcl({ age: 70, sex: 'M', heightIn: 70, weightKg: 80, scr: 1.0 });
  near(r.ibw, 73.0); near(r.adjbw, 75.8);
  near(r.actual.crcl, 77.8); near(r.ideal.crcl, 71.0); near(r.adjusted.crcl, 73.7);
  assert.equal(r.suggest, 'ideal');                  // 80 kg is within 120% of 73
});

test('women: 45.5 kg base and the 0.85 factor', () => {
  const r = crcl({ age: 80, sex: 'F', heightIn: 64, weightKg: 60, scr: 1.2 });
  near(r.ibw, 54.7);
  near(r.ideal.crcl, (60 * 54.7) / (72 * 1.2) * 0.85, 0.2);
});

test('suggested weight follows actual vs ideal', () => {
  assert.equal(crcl({ age: 80, sex: 'F', heightIn: 64, weightKg: 50, scr: 1 }).suggest, 'actual');     // below IBW
  assert.equal(crcl({ age: 60, sex: 'M', heightIn: 70, weightKg: 110, scr: 1 }).suggest, 'adjusted'); // > 120% IBW
});

test('below ideal weight, the ideal and adjusted results use actual weight', () => {
  const r = crcl({ age: 80, sex: 'F', heightIn: 64, weightKg: 50, scr: 1 });
  near(r.ideal.crcl, r.actual.crcl, 0.01); near(r.adjusted.crcl, r.actual.crcl, 0.01);
});

test('optional cap and optional low-SCr rounding', () => {
  const base = { age: 30, sex: 'M', heightIn: 72, weightKg: 80, scr: 0.5 };
  assert.ok(crcl(base).actual.crcl > 200);
  assert.equal(crcl({ ...base, cap: 125 }).actual.crcl, 125);
  const r = crcl({ ...base, roundScr: 1.0 });
  assert.equal(r.scrUsed, 1.0);
  assert.ok(r.notes.some(n => /rounded up/i.test(n)));
});

test('short patients get a note instead of a negative or tiny ideal weight', () => {
  const r = crcl({ age: 85, sex: 'F', heightIn: 56, weightKg: 45, scr: 1 });
  assert.ok(r.ibw > 0);
  assert.ok(r.notes.some(n => /under 5 feet/i.test(n)));
});

test('an implausible creatinine (likely µmol/L typed as mg/dL) is flagged', () => {
  assert.ok(crcl({ age: 70, sex: 'M', heightIn: 70, weightKg: 80, scr: 88 }).notes.some(n => /µmol/.test(n)));
});

test('missing inputs give no result rather than a wrong one', () => {
  assert.equal(crcl({ age: 70, sex: 'M', heightIn: 0, weightKg: 80, scr: 1 }), null);
});

test('unit helpers', () => {
  near(toKg(176, 'lb'), 79.8); near(toIn(178, 'cm'), 70.1); near(toMgDl(88.4, 'umol'), 1.0, 0.01);
});

test('the reverse unit slip (mg/dL typed with the unit on µmol/L) and implausible heights are flagged', () => {
  assert.ok(crcl({ age: 70, sex: 'M', heightIn: 70, weightKg: 80, scr: 1 / 88.4 }).notes.some(n => /mg\/dL/.test(n) && /unit/i.test(n)));
  assert.ok(crcl({ age: 70, sex: 'M', heightIn: 170, weightKg: 80, scr: 1 }).notes.some(n => /height/i.test(n)));
});

test('a weight exactly at 120% of ideal is still "ideal" (no floating-point slip), and a capped result says so', () => {
  assert.equal(crcl({ age: 60, sex: 'M', heightIn: 75, weightKg: 101.4, scr: 1 }).suggest, 'ideal');
  assert.ok(crcl({ age: 30, sex: 'M', heightIn: 72, weightKg: 80, scr: 0.5, cap: 125 }).notes.some(n => /capped/i.test(n)));
});
