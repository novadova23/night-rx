import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderBarcode } from './helpers/barcode-image.mjs';
import { loadImage, fixturePath } from './helpers/load-image.mjs';
import { decodeBarcode, ndcCandidatesFromUpc, isValidCheckDigit } from '../src/scan/barcode.js';

const UPC = '300093350106';   // "3" + NDC 0009335010 + check digit 6

test('check digit validation', () => {
  assert.equal(isValidCheckDigit(UPC), true);
  assert.equal(isValidCheckDigit('300093350101'), false);
  assert.equal(isValidCheckDigit('4006381333931'), true);   // EAN-13
});

test('decodes a UPC-A drawn at 2 px per module, rotated 8 degrees, with noise', () => {
  assert.equal(decodeBarcode(renderBarcode(UPC, { deg: 8 })), UPC);
});

test('decodes upside-down, vertical, and larger barcodes', () => {
  assert.equal(decodeBarcode(renderBarcode(UPC, { deg: 180 })), UPC);
  assert.equal(decodeBarcode(renderBarcode(UPC, { vertical: true, deg: -6, width: 300, height: 420 })), UPC);
  assert.equal(decodeBarcode(renderBarcode(UPC, { module: 4, width: 700, height: 300, deg: -5 })), UPC);
});

test('decodes an EAN-13', () => {
  assert.equal(decodeBarcode(renderBarcode('4006381333931', { deg: 3 })), '4006381333931');
});

test('a barcode with a wrong check digit is rejected', () => {
  assert.equal(decodeBarcode(renderBarcode('300093350101')), null);
});

test('a tray photo with no barcode returns null', async () => {
  assert.equal(decodeBarcode(await loadImage(fixturePath('blue-cap.png'))), null);
  assert.equal(decodeBarcode(await loadImage(fixturePath('white-oblong.png'))), null);
});

test('ndcCandidatesFromUpc lists the three hyphenations of the 10-digit NDC', () => {
  assert.deepEqual(ndcCandidatesFromUpc(UPC), ['0009-3350-10', '00093-350-10', '00093-3501-0']);
  assert.deepEqual(ndcCandidatesFromUpc('012345678905'), []);   // not a drug UPC (does not start with 3)
});
