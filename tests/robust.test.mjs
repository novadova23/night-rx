import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadImage, fixturePath } from './helpers/load-image.mjs';
import { VARIANTS } from './helpers/perturb.mjs';
import { countPills } from '../src/count/engine.js';
import { photoQuality } from '../src/count/quality.js';

const truth = JSON.parse(readFileSync(fixturePath('truth.json'), 'utf8'));

// The engine must never be silently wrong: under a different exposure, colour cast or orientation a count is
// either still right (within 2), or the photo is rejected, or the result is marked uncertain.
for (const name of ['white-round', 'white-oblong', 'white-triangle', 'yellow-white-cap', 'purple-cap', 'blue-cap']) {
  test(`${name}: exposure, colour cast and rotation never give a silently wrong count`, async () => {
    const t = truth.find(x => x.name === name), img = await loadImage(fixturePath(t.file));
    for (const [label, fn] of Object.entries(VARIANTS)) {
      const v = fn(img), q = photoQuality(v);
      if (!q.ok) { assert.ok(['dark', 'bright', 'blurry'].includes(q.reason), `${label}: rejected as ${q.reason}`); continue; }
      const r = countPills(v);
      assert.ok(Math.abs(r.count - t.expected) <= 2 || r.uncertain.length > 0, `${label}: counted ${r.count} for ${t.expected} with no warning`);
    }
  });
}

test('plain fixture photos are not marked uncertain and darker photos are corrected, not just flagged', async () => {
  for (const t of truth) {
    const img = await loadImage(fixturePath(t.file));
    assert.deepEqual(countPills(img).uncertain, [], t.name);
  }
  for (const name of ['white-round', 'white-oblong']) {
    const t = truth.find(x => x.name === name), r = countPills(VARIANTS['darker 15%'](await loadImage(fixturePath(t.file))));
    assert.ok(Math.abs(r.count - t.expected) <= 1, `${name} darker: ${r.count}`);
  }
});

test('a blown-out photo is rejected as too bright', async () => {
  const q = photoQuality(VARIANTS['brighter 15%'](await loadImage(fixturePath('white-round.png'))));
  assert.deepEqual(q, { ok: false, reason: 'bright' });
});
