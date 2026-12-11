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
