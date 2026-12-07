import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchFdaProduct, fetchDailyMedImage, resolveScan } from '../src/data/lookup.js';
import { MemoryStore } from '../src/data/store.js';

const json = body => ({ ok: true, json: async () => body, blob: async () => new Blob(['img'], { type: 'image/jpeg' }) });
const CAND = ['0009-3350-10', '00093-350-10', '00093-3501-0'];

test('fetchFdaProduct asks openFDA for each hyphenation and maps the hit to a product', async () => {
  const asked = [];
  const fetchImpl = async url => {
    asked.push(decodeURIComponent(url));
    if (!url.includes('00093-350-10')) return { ok: false, status: 404 };
    return json({ results: [{ generic_name: 'Oxycodone Hydrochloride', brand_name: 'Oxycodone HCl', dosage_form: 'TABLET', active_ingredients: [{ name: 'OXYCODONE HYDROCHLORIDE', strength: '5 mg/1' }], packaging: [{ package_ndc: '0093-350-10' }, { package_ndc: '00093-350-10' }] }] });
  };
  const p = await fetchFdaProduct(CAND, { fetchImpl });
  assert.deepEqual(p, { ndc: '00093035010', name: 'Oxycodone Hydrochloride', strength: '5 mg', form: 'Tablet' });
  assert.ok(asked[0].startsWith('https://api.fda.gov/drug/ndc.json?search=packaging.package_ndc:"0009-3350-10"'));
});

test('fetchFdaProduct resolves null when offline, on errors, and on a hang', async () => {
  assert.equal(await fetchFdaProduct(CAND, { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }), null);
  assert.equal(await fetchFdaProduct(CAND, { fetchImpl: async () => ({ ok: false, status: 500 }) }), null);
  const t0 = Date.now();
  assert.equal(await fetchFdaProduct(CAND, { fetchImpl: () => new Promise(() => {}), timeoutMs: 80 }), null);
  assert.ok(Date.now() - t0 < 1000);
});

test('fetchDailyMedImage finds the label by NDC and returns the package label image', async () => {
  const asked = [];
  const fetchImpl = async url => {
    asked.push(url);
    if (url.includes('/spls.json')) return json({ data: [{ setid: 'abc-123', title: 'X' }] });
    if (url.includes('/media.json')) return json({ data: { media: [{ name: 'structure.jpg', mime_type: 'image/jpeg', url: 'https://dailymed.nlm.nih.gov/dailymed/image.cfm?setid=abc-123&name=structure.jpg' }, { name: 'oxy-5mg-label.jpg', mime_type: 'image/jpeg', url: 'https://dailymed.nlm.nih.gov/dailymed/image.cfm?setid=abc-123&name=oxy-5mg-label.jpg' }] } });
    return json({});
  };
  const blob = await fetchDailyMedImage('00093-350-10', { fetchImpl });
  assert.equal(await blob.text(), 'img');
  assert.deepEqual(asked, ['https://dailymed.nlm.nih.gov/dailymed/services/v2/spls.json?ndc=00093-350-10&pagesize=1', 'https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/abc-123/media.json', 'https://dailymed.nlm.nih.gov/dailymed/image.cfm?setid=abc-123&name=oxy-5mg-label.jpg']);
});

test('fetchDailyMedImage resolves null when nothing is found or the network fails', async () => {
  assert.equal(await fetchDailyMedImage('00093-350-10', { fetchImpl: async () => json({ data: [] }) }), null);
  assert.equal(await fetchDailyMedImage('00093-350-10', { fetchImpl: async () => { throw new TypeError('x'); } }), null);
  assert.equal(await fetchDailyMedImage('00093-350-10', { fetchImpl: () => new Promise(() => {}), timeoutMs: 80 }), null);
});

test('resolveScan prefers the pharmacy list, then saved products, then openFDA, and remembers what it finds', async () => {
  const store = new MemoryStore(), scan = { upc: '300093350106', candidates: CAND };
  const never = async () => { throw new Error('network must not be used'); };
  await store.putCatalog([{ ndc: '00093035010', name: 'Oxycodone tab', strength: '5 mg', form: '' }]);
  assert.equal((await resolveScan(scan, store, { fetchImpl: never })).name, 'Oxycodone tab');
  await store.putCatalog([]);
  assert.equal(await resolveScan(scan, store, { fetchImpl: async () => { throw new TypeError('offline'); } }), null);
  await store.putProduct({ ndc: 'UPC300093350106', name: 'Typed by hand', strength: '', form: '' });
  assert.equal((await resolveScan(scan, store, { fetchImpl: never })).name, 'Typed by hand');
  const s2 = new MemoryStore();
  const fda = async () => json({ results: [{ generic_name: 'Morphine', dosage_form: 'TABLET', active_ingredients: [{ strength: '15 mg/1' }], packaging: [{ package_ndc: '0009-3350-10' }] }] });
  assert.equal((await resolveScan(scan, s2, { fetchImpl: fda })).ndc, '00009335010');
  assert.equal((await resolveScan(scan, s2, { fetchImpl: never })).name, 'Morphine');
});
