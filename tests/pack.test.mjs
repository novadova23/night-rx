import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePack } from '../src/data/pack.js';
import { MemoryStore } from '../src/data/store.js';
import { samplePack } from './helpers/pack-fixture.mjs';

test('a well-formed setup file is accepted', () => {
  const r = validatePack(samplePack());
  assert.equal(r.ok, true);
  assert.equal(r.pack.catalog.length, 3);
});

test('a file that is not a Night Rx setup file is refused with a reason', () => {
  assert.match(validatePack({ hello: 1 }).error, /not a Night Rx setup file/i);
  assert.match(validatePack(samplePack({ version: 99 })).error, /newer version/i);
});

test('a partial setup file is accepted and missing parts are empty', () => {
  const r = validatePack({ format: 'night-rx-pack', version: 1, contacts: [{ label: 'A', number: '1' }] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.pack.catalog, []);
  assert.equal(r.pack.recon, null);
});

test('malformed parts are refused, naming the part', () => {
  assert.match(validatePack(samplePack({ catalog: [{ name: 'X' }] })).error, /count books/i);
  assert.match(validatePack(samplePack({ xreact: { drugs: ['a', 'b'], m: [['']] } })).error, /cross-reactivity/i);
});

test('the store keeps one setup file', async () => {
  const s = new MemoryStore();
  assert.equal(await s.getPack(), null);
  await s.putPack(validatePack(samplePack()).pack);
  assert.equal((await s.getPack()).contacts.length, 2);
});

test('setup-file values that end up in the page are checked: images, page numbers, table numbers', () => {
  const bad = samplePack(); bad.docs[0].pages = ['" onerror="alert(1)'];
  assert.match(validatePack(bad).error, /reference documents/i);
  const bad2 = samplePack(); bad2.docs[0].index = { X: '1" onclick="x' };
  assert.match(validatePack(bad2).error, /reference documents/i);
  const bad3 = samplePack(); bad3.vanc.goals['10-20'].weights = ['50"><img>', 55];
  assert.match(validatePack(bad3).error, /vancomycin/i);
  const bad4 = samplePack(); bad4.vanc.goals['10-20'].bands = []; bad4.vanc.goals['10-20'].cells = [[], []];
  assert.match(validatePack(bad4).error, /vancomycin/i);
  assert.match(validatePack(samplePack({ version: 0 })).error, /damaged|not a valid/i);
});
