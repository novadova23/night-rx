// Online lookups, used only when there is signal. Every function resolves null on any failure.
//
// Endpoints (documented at https://open.fda.gov/apis/drug/ndc/ and
// https://dailymed.nlm.nih.gov/dailymed/app-support-web-services.cfm):
//   openFDA NDC directory: https://api.fda.gov/drug/ndc.json?search=packaging.package_ndc:"<hyphenated NDC>"&limit=1
//   DailyMed label by NDC: https://dailymed.nlm.nih.gov/dailymed/services/v2/spls.json?ndc=<hyphenated NDC>&pagesize=1
//   DailyMed label media:  https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/<setid>/media.json
// Whether DailyMed allows these calls from a web page (CORS) could not be checked from the build
// machine; if it refuses, fetchDailyMedImage returns null and the app falls back to a bottle photo.
import { ndc11, findByNdc } from './catalog.js';

const FDA = 'https://api.fda.gov/drug/ndc.json', DAILYMED = 'https://dailymed.nlm.nih.gov/dailymed/services/v2';

async function get(url, { fetchImpl = fetch, timeoutMs = 5000 } = {}) {
  let timer;
  const ctl = typeof AbortController === 'undefined' ? null : new AbortController();
  try {
    const res = await Promise.race([
      fetchImpl(url, ctl ? { signal: ctl.signal } : undefined),
      new Promise((_, rej) => { timer = setTimeout(() => { if (ctl) ctl.abort(); rej(new Error('timeout')); }, timeoutMs); }),
    ]);
    return res && res.ok ? res : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

const title = s => String(s || '').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());

/** Look a scanned package up in the FDA NDC directory. candidates = hyphenated 10-digit NDCs. */
export async function fetchFdaProduct(candidates, opts = {}) {
  for (const ndc of candidates) {
    const res = await get(`${FDA}?search=packaging.package_ndc:%22${encodeURIComponent(ndc)}%22&limit=1`, opts);
    if (!res) continue;
    let r;
    try { r = (await res.json()).results?.[0]; } catch { r = null; }
    if (!r) continue;
    const strength = (r.active_ingredients || []).map(a => String(a.strength || '').replace(/\/1$/, '')).filter(Boolean).join(' / ');
    return { ndc: ndc11(ndc), name: r.generic_name || r.brand_name || 'Unknown product', strength, form: title(r.dosage_form) };
  }
  return null;
}

/** The package label image for an NDC, as a Blob. */
export async function fetchDailyMedImage(ndc, opts = {}) {
  try {
    const spl = await get(`${DAILYMED}/spls.json?ndc=${encodeURIComponent(ndc)}&pagesize=1`, opts);
    const setid = spl && (await spl.json()).data?.[0]?.setid;
    if (!setid) return null;
    const med = await get(`${DAILYMED}/spls/${setid}/media.json`, opts);
    const media = ((med && (await med.json()).data?.media) || []).filter(m => /^image\//.test(m.mime_type || ''));
    if (!media.length) return null;
    const pick = media.find(m => /label|carton|bottle|container|pdp|package/i.test(m.name || '')) || media[media.length - 1];
    const img = await get(pick.url, opts);
    return img ? await img.blob() : null;
  } catch { return null; }
}

/** Work out which product a scan is: pharmacy list, then products saved earlier, then openFDA (saved for next time). */
export async function resolveScan(scan, store, opts = {}) {
  const listed = findByNdc(await store.getCatalog(), scan.candidates);
  if (listed) return listed;
  for (const key of [...scan.candidates.map(ndc11), 'UPC' + scan.upc]) { const p = key && await store.getProduct(key); if (p) return p; }
  const found = scan.candidates.length ? await fetchFdaProduct(scan.candidates, opts) : null;
  if (found) { try { await store.putProduct(found); } catch { /* lookup still succeeded */ } }
  return found;
}
