import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { loadImage, fixturePath } from './helpers/load-image.mjs';

const truthFile = fixturePath('truth.json');

test('truth.json exists with 9 fixtures', () => {
  assert.ok(existsSync(truthFile), 'truth.json missing');
  const truth = JSON.parse(readFileSync(truthFile, 'utf8'));
  assert.equal(truth.length, 9);
});

test('each fixture dot count equals the PillEye count and image loads', async () => {
  const truth = JSON.parse(readFileSync(truthFile, 'utf8'));
  for (const t of truth) {
    assert.equal(t.dots.length, t.expected, `${t.name}: ${t.dots.length} dots vs ${t.expected}`);
    const img = await loadImage(fixturePath(t.file));
    assert.ok(img.width > 500, `${t.name} width ${img.width}`);
  }
});
