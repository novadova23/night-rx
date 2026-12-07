import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { expected } from '../tools/build-sw.mjs';

test('sw.js precache list and version match the app files (run node tools/build-sw.mjs)', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.equal(sw, expected(sw));
});
