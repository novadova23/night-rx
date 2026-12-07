// Black / dark trays (the pharmacist's first phone test used one).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadImage, fixturePath } from './helpers/load-image.mjs';
import { countPills } from '../src/count/engine.js';
import { photoQuality } from '../src/count/quality.js';

const dark = f => fixturePath('dark/' + f);
const TRUTH = 37;   // hand count of dark-oval.png

test('white tablets on a black tray are counted', async () => {
  const r = countPills(await loadImage(dark('dark-oval.png')));
  assert.equal(r.reason, null);
  assert.ok(Math.abs(r.count - TRUTH) <= 1, `counted ${r.count}, expected ${TRUTH}`);
});

test('a black-tray photo passes the photo check', async () => {
  assert.deepEqual(photoQuality(await loadImage(dark('dark-oval.png'))), { ok: true, reason: null });
});

test('an empty stretch of black tray with glare counts no pills', async () => {
  const r = countPills(await loadImage(dark('dark-empty-strip.png')));
  assert.equal(r.count, 0);
});
