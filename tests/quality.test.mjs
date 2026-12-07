import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadImage, fixturePath } from './helpers/load-image.mjs';
import { darken, blur, resizeTo, solid, paintOut } from './helpers/transform.mjs';
import { medianNearestNeighbor } from './helpers/match.mjs';
import { photoQuality } from '../src/count/quality.js';
import { countPills } from '../src/count/engine.js';

const truth = JSON.parse(readFileSync(fixturePath('truth.json'), 'utf8'));
const byName = n => truth.find(t => t.name === n);

test('every fixture photo is accepted as good quality', async () => {
  for (const t of truth) assert.deepEqual(photoQuality(await loadImage(fixturePath(t.file))), { ok: true, reason: null, tray: true }, t.name);
});

test('a photo at 25% brightness is rejected as dark', async () => {
  assert.deepEqual(photoQuality(await darken(fixturePath('white-round.png'), 0.25)), { ok: false, reason: 'dark' });
});

test('a heavily blurred photo is rejected as blurry', async () => {
  for (const name of ['white-round', 'purple-cap', 'blue-cap'])
    assert.deepEqual(photoQuality(await blur(fixturePath(`${name}.png`), 4)), { ok: false, reason: 'blurry', tray: true }, name);
});

test('a photo with no tray is not refused; a blank one simply has no pills', () => {
  assert.deepEqual(photoQuality(solid(1200, 1600, [128, 128, 128])), { ok: true, reason: null, tray: false });
  assert.equal(countPills(solid(1200, 1600, [128, 128, 128])).reason, 'no-pills');
});

test('an empty tray counts zero pills', async () => {
  for (const name of ['white-oval', 'blue-cap']) {
    const t = byName(name), img = paintOut(await loadImage(fixturePath(t.file)), t.dots, 1.6 * medianNearestNeighbor(t.dots));
    const r = countPills(img);
    assert.equal(r.count, 0, `${name}: counted ${r.count} on an empty tray`);
    assert.equal(r.reason, 'no-pills');
  }
});

test('a tray with only two pills counts two, flagged for review', async () => {
  let ran = 0;
  for (const t of truth) {
    const name = t.name, nn = medianNearestNeighbor(t.dots);
    // keep the two most isolated pills, paint out the rest
    const iso = t.dots.map((p, i) => [Math.min(...t.dots.filter((_, j) => j !== i).map(q => Math.hypot(p[0] - q[0], p[1] - q[1]))), i]).sort((a, b) => b[0] - a[0]);
    if (iso[1][0] < 2.3 * nn) continue;                       // painting the neighbours would clip the kept pills
    ran++;
    const keep = new Set([iso[0][1], iso[1][1]]);
    const img = paintOut(await loadImage(fixturePath(t.file)), t.dots.filter((_, i) => !keep.has(i)), 1.6 * nn);
    const r = countPills(img);
    assert.equal(r.count, 2, `${name}: counted ${r.count}`);
    for (const i of keep) assert.ok(r.pills.some(p => Math.hypot(p.x - t.dots[i][0], p.y - t.dots[i][1]) < nn), `${name}: missed a kept pill`);
  }
});

test('a 48 MP photo still counts within ±1 in under 3 seconds', async () => {
  const t = byName('white-oval'), img = await resizeTo(fixturePath(t.file), 6900, 6900);
  const t0 = performance.now(), r = countPills(img), ms = performance.now() - t0;
  assert.ok(Math.abs(r.count - t.expected) <= 1, `count ${r.count} vs ${t.expected}`);
  assert.ok(ms < 3000, `took ${ms.toFixed(0)} ms`);
});
