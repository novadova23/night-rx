// Live mode counts small frames: the count must stay close to the full count.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadImage, fixturePath } from './helpers/load-image.mjs';
import { countPills } from '../src/count/engine.js';
import { LIVE_SIDE } from '../src/count/mask.js';

const truth = JSON.parse(readFileSync(new URL('./fixtures/truth.json', import.meta.url)));

test('live working size is small', () => { assert.equal(LIVE_SIDE, 440); });

for (const t of truth) {
  test(`live count of ${t.name} is within 2 of the truth`, async () => {
    const r = countPills(await loadImage(fixturePath(t.file)), { workSide: LIVE_SIDE });
    assert.ok(Math.abs(r.count - t.expected) <= 2, `live ${r.count} vs ${t.expected}`);
  });
}

import { coverRect } from '../src/ui/photo.js';
test('the part of the camera frame the preview shows (cover crop)', () => {
  // landscape 1440x1080 frame in a portrait 360x540 preview: only a centred 720-wide strip is visible
  assert.deepEqual(coverRect(1440, 1080, 360, 540), { sx: 360, sy: 0, sw: 720, sh: 1080 });
  // portrait 1080x1440 in a 361x550 box: full height, centred width
  const r = coverRect(1080, 1440, 361, 550);
  assert.equal(r.sy, 0); assert.equal(r.sh, 1440); assert.ok(Math.abs(r.sw - 1440 * 361 / 550) < 1);
});
