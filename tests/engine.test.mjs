import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadImage, fixturePath } from './helpers/load-image.mjs';
import { matchPoints, medianNearestNeighbor } from './helpers/match.mjs';
import { countPills } from '../src/count/engine.js';

const truth = JSON.parse(readFileSync(fixturePath('truth.json'), 'utf8'));

for (const t of truth) {
  test(`${t.name}: count within ±1 of ${t.expected}, recall and precision ≥ 0.97`, async () => {
    const img = await loadImage(fixturePath(t.file));
    const r = countPills(img);
    assert.ok(Math.abs(r.count - t.expected) <= 1, `count ${r.count} vs ${t.expected}`);
    assert.equal(r.count, r.pills.length, 'count must equal number of dots');
    const maxDist = 0.5 * medianNearestNeighbor(t.dots);
    const m = matchPoints(r.pills.map(p => [p.x, p.y]), t.dots, maxDist);
    assert.ok(m.recall >= 0.97, `recall ${m.recall.toFixed(3)}`);
    assert.ok(m.precision >= 0.97, `precision ${m.precision.toFixed(3)}`);
    for (const p of r.pills) assert.equal(typeof p.doubtful, 'boolean');
  });
}
