// Name a scanned bottle (or pick it from the pharmacy list) when the barcode is not recognised.
import { h, esc, header, fmtNdc } from './dom.js';
import { ndc11 } from '../data/catalog.js';
import { decodePhoto, canvasToBlob, scaled } from './photo.js';

export async function render(root, params, ctx) {
  const scan = params.scan, cur = scan.product || {};
  const view = h(`<div data-screen="product"></div>`);
  view.append(header('Name this drug', ctx, { backButton: false }));
  view.append(h(`<p class="muted">Barcode ${esc(scan.upc)}. Saved on this phone, so the next scan of this bottle is recognised.</p>`));
  const form = h(`<form class="stack" novalidate>
    <label class="field"><span>Drug name</span><input type="text" name="name" aria-label="Drug name" autocomplete="off" value="${esc(cur.name || '')}"></label>
    <div data-matches class="stack" style="margin-top:0"></div>
    <label class="field"><span>Strength</span><input type="text" name="strength" aria-label="Strength" autocomplete="off" placeholder="5 mg" value="${esc(cur.strength || '')}"></label>
    <label class="field"><span>NDC (optional)</span><input type="text" name="ndc" aria-label="NDC" inputmode="numeric" autocomplete="off" placeholder="00000-0000-00" value="${esc(cur.ndc && !cur.ndc.startsWith('UPC') ? fmtNdc(cur.ndc) : '')}"></label>
    <p class="muted" data-error style="color:var(--danger)" hidden></p>
    <button type="button" class="btn" data-bottle-btn><span>Photograph the bottle</span></button>
    <input type="file" accept="image/*" capture="environment" data-bottle-input hidden>
    <div class="row"><button type="button" class="btn" data-cancel>Cancel</button><button type="submit" class="btn primary">Save drug</button></div>
  </form>`);
  view.append(form);
  root.append(view);

  const backToCamera = product => ctx.navigate('camera', { scan: { upc: scan.upc, candidates: scan.candidates, product } }, { replace: true });
  const err = form.querySelector('[data-error]'), matches = form.querySelector('[data-matches]');
  let catalog = [], bottle = null;
  ctx.store.getCatalog().then(c => { catalog = c; }, () => {});   // listeners below must attach before any await

  form.name.addEventListener('input', () => {
    matches.innerHTML = '';
    const q = form.name.value.trim().toLowerCase();
    if (q.length < 2) return;
    for (const p of catalog.filter(c => c.name.toLowerCase().includes(q)).slice(0, 5)) {
      const b = h(`<button type="button" class="btn" style="text-align:left">${esc(p.name)} ${esc(p.strength)} <span class="muted">${esc(fmtNdc(p.ndc))}</span></button>`);
      b.addEventListener('click', () => { form.name.value = p.name; form.strength.value = p.strength; form.ndc.value = fmtNdc(p.ndc); matches.innerHTML = ''; });
      matches.append(b);
    }
  });
  form.querySelector('[data-bottle-btn]').addEventListener('click', () => form.querySelector('[data-bottle-input]').click());
  form.querySelector('[data-bottle-input]').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try { bottle = await canvasToBlob(scaled((await decodePhoto(f, 800)).canvas, 480)); form.querySelector('[data-bottle-btn] span').textContent = 'Bottle photo added'; }
    catch { ctx.toast('That file could not be opened as a photo.', { error: true }); }
  });
  form.querySelector('[data-cancel]').addEventListener('click', () => backToCamera(scan.product || null));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const name = form.name.value.trim(), typed = form.ndc.value.trim(), ndc = typed ? ndc11(typed) : 'UPC' + scan.upc;
    if (!name) { err.hidden = false; err.textContent = 'Enter the drug name.'; return; }
    if (!ndc) { err.hidden = false; err.textContent = 'That NDC is not valid. Use the 5-4-2 form with hyphens, or leave it blank.'; return; }
    const product = { ndc, name, strength: form.strength.value.trim(), form: '', upc: scan.upc };
    try {
      await ctx.store.putProduct(product);
      if (ndc !== 'UPC' + scan.upc) await ctx.store.putProduct({ ...product, ndc: 'UPC' + scan.upc, alias: ndc });   // so the barcode finds it next time
      if (bottle) await ctx.store.putImage('bottle:' + ndc, bottle);
      backToCamera(product);
    } catch (ex) { ctx.toast(ex.message, { error: true }); }
  });
}
