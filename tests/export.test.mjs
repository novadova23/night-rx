import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countsToCsv, flagChanges } from '../src/export/csv.js';

const at = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi).getTime();
const rec = o => ({ id: String(Math.random()), ts: at(2026, 12, 7, 2, 14), user: 'Brandon', count: 54, memo: '', ndc: null, product: null, ...o });

test('CSV has the count-sheet columns in order, newest first as given', () => {
  const csv = countsToCsv([rec({ ndc: '00093035010', product: { name: 'Oxycodone tab', strength: '5 mg' }, count: 82 })]);
  assert.equal(csv, 'Date,Time,Drug,NDC,Count,User,Memo\r\n2026-12-07,02:14,Oxycodone tab 5 mg,00093-0350-10,82,Brandon,\r\n');
});

test('unlabeled counts have blank drug and NDC; hand-named drugs without an NDC have a blank NDC', () => {
  const lines = countsToCsv([rec({}), rec({ ndc: 'UPC300093350106', product: { name: 'Typed', strength: '' } })]).split('\r\n');
  assert.equal(lines[1], '2026-12-07,02:14,,,54,Brandon,');
  assert.equal(lines[2], '2026-12-07,02:14,Typed,,54,Brandon,');
});

test('commas, quotes and line breaks are quoted; formula-looking text is neutralised', () => {
  const lines = countsToCsv([rec({ memo: 'recount, "short" by 2' }), rec({ memo: '=HYPERLINK("x")' }), rec({ memo: 'line one\nline two' })]);
  assert.ok(lines.includes('"recount, ""short"" by 2"'));
  assert.ok(lines.includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(lines.includes('"line one\nline two"'));
});

test('flagChanges marks a count more than 10% away from the previous count of the same drug', () => {
  const a = rec({ ndc: 'A', ts: 3, count: 60 }), b = rec({ ndc: 'A', ts: 2, count: 80 }), c = rec({ ndc: 'A', ts: 1, count: 82 }), u1 = rec({ ts: 5, count: 10 }), u2 = rec({ ts: 4, count: 90 });
  const f = flagChanges([u1, u2, a, b, c]);
  assert.deepEqual([f.get(a.id), f.get(b.id), f.get(c.id)], [80, undefined, undefined]);
  assert.equal(f.has(u1.id), false, 'unlabeled counts are different drugs and are never compared');
});

// ---- count books (Phase 2) ----
import { countsToBookCsv } from '../src/export/csv.js';
import { samplePack } from './helpers/pack-fixture.mjs';

test('book export lists every count-book line in order with its latest count, then counts not in any book', () => {
  const cat = samplePack().catalog;
  const t0 = new Date(2026, 11, 10, 2, 0).getTime();
  const recs = [
    { id: 'a', ts: t0, ndc: '22222222201', count: 14, product: { name: 'EXAMPLINE 2MG' } },
    { id: 'b', ts: t0, ndc: '11111111101', count: 30, product: { name: 'TESTADONE 5MG' } },
    { id: 'c', ts: t0 + 60000, ndc: '11111111101', count: 29, product: { name: 'TESTADONE 5MG' } },
    { id: 'd', ts: t0, ndc: '99999999999', count: 5, product: { name: 'OTHER' } },
  ];
  const lines = countsToBookCsv(recs, cat).trim().split('\r\n');
  assert.equal(lines[0], 'Book,Line,Medication,NDC,Count,Date,Time,User,Memo');
  assert.match(lines[1], /^BOOK ONE,1,TESTADONE 5MG,11111-1111-01,29,/);    // latest of two counts
  assert.match(lines[2], /^BOOK ONE,2,TESTADONE 10MG,11111-1111-02,,/);     // not counted yet: blank
  assert.match(lines[3], /^BOOK TWO,1,EXAMPLINE 2MG,22222-2222-01,14,/);
  assert.match(lines[4], /^\(not in a count book\),,OTHER,99999-9999-99,5,/);
  assert.equal(lines.length, 5);
});

test('book export keeps counts with no NDC and sorts drugs outside the books by name', () => {
  const t0 = new Date(2026, 11, 10, 2, 0).getTime();
  const recs = [
    { id: 'z', ts: t0 + 5, ndc: '99999999998', count: 3, product: { name: 'ZETA' } },
    { id: 'y', ts: t0, ndc: '99999999999', count: 5, product: { name: 'ALPHA' } },
    { id: 'n', ts: t0, ndc: null, count: 7, product: null, memo: 'loose' },
  ];
  const lines = countsToBookCsv(recs, samplePack().catalog).trim().split('\r\n');
  const tail = lines.slice(4);
  assert.match(tail[0], /,ALPHA,/); assert.match(tail[1], /,ZETA,/);
  assert.match(tail[2], /^\(no drug chosen\),,,,7,/);
});
