import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, importCatalog, findByNdc, ndc11 } from '../src/data/catalog.js';
import { ndcCandidatesFromUpc } from '../src/scan/barcode.js';

test('parseCsv handles quoted commas, escaped quotes, CRLF, and a trailing newline', () => {
  assert.deepEqual(parseCsv('Drug,NDC\r\n"Oxycodone, IR 5 mg",00093-0350-10\r\n"He said ""hi""",1\r\n'),
    [['Drug', 'NDC'], ['Oxycodone, IR 5 mg', '00093-0350-10'], ['He said "hi"', '1']]);
});

test('ndc11 pads each hyphenation to the 11-digit billing form', () => {
  assert.equal(ndc11('0009-3350-10'), '00009335010');
  assert.equal(ndc11('00093-350-10'), '00093035010');
  assert.equal(ndc11('00093-3501-0'), '00093350100');
  assert.equal(ndc11('00093035010'), '00093035010');
});

test('importCatalog finds the drug and NDC columns by header name', () => {
  const cat = importCatalog(parseCsv('Count,Drug Name,Strength,NDC #\n,Oxycodone tab,5 mg,00093-0350-10\n,Morphine ER,15 mg,42858-0801-01\n,,,\n'));
  assert.deepEqual(cat, [
    { ndc: '00093035010', name: 'Oxycodone tab', strength: '5 mg', form: '' },
    { ndc: '42858080101', name: 'Morphine ER', strength: '15 mg', form: '' },
  ]);
});

test('importCatalog rejects a sheet with no NDC column', () => {
  assert.throws(() => importCatalog(parseCsv('Drug,Count\nOxycodone,5\n')), /NDC/);
});

test('findByNdc matches a scanned UPC to a catalog row stored in 11-digit form', () => {
  const cat = importCatalog(parseCsv('Drug,NDC\nOxycodone tab,00093-0350-10\n'));
  assert.equal(findByNdc(cat, ndcCandidatesFromUpc('300093350106')).name, 'Oxycodone tab');
  assert.equal(findByNdc(cat, ndcCandidatesFromUpc('300093350205')), null);
});
