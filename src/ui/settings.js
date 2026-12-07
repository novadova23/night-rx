// Settings: who is counting, how the dots look, what gets counted, and the pharmacy's drug list.
import { h, esc, header } from './dom.js';
import { parseCsv, importCatalog } from '../data/catalog.js';
import { DOT_COLORS } from './photo.js';

export async function render(root, _params, ctx) {
  const s = ctx.settings, view = h('<div data-screen="settings"></div>');
  view.append(header('Settings', ctx, { backButton: false }));
  const form = h(`<div>
    <label class="field"><span>Your name</span><input type="text" aria-label="Your name" autocomplete="off" placeholder="Shown on every count" value="${esc(s.user)}"></label>
    <h2>Counting dots</h2>
    <div class="card">
      <div class="swatches" role="radiogroup" aria-label="Dot colour">${Object.entries(DOT_COLORS).map(([k, v]) => `<label class="swatch"><input type="radio" name="dot" value="${k}" aria-label="${k[0].toUpperCase() + k.slice(1)}"${s.dotColor === k ? ' checked' : ''}><span style="background:${v}"></span></label>`).join('')}</div>
      <label class="field"><span>Dot size</span><input type="range" min="0" max="1" step="0.05" value="${s.dotSize}" aria-label="Dot size"></label>
      <div class="preview"><span class="dot" data-preview style="position:static;margin:0"></span></div>
    </div>
    <h2>What gets counted</h2>
    <label class="card check-row"><input type="checkbox" aria-label="Only count pills on the tray"${s.trayOnly ? ' checked' : ''}><span>Only count pills on the tray<br><span class="muted">Pills in the channel or off the tray are ignored.</span></span></label>
    <h2>Your drug list</h2>
    <div class="card">
      <p data-catalog-status class="muted"></p>
      <p class="muted" style="margin-top:6px">Save your count sheet as a CSV with a drug name column and an NDC column, then load it here. Scanned bottles are matched against it with no signal.</p>
      <button type="button" class="btn" data-catalog-btn style="width:100%;margin-top:10px;background:var(--tile-2)">Load a CSV file</button>
      <input type="file" accept=".csv,text/csv,text/plain" data-catalog-input hidden>
    </div>
    <p class="muted" style="margin-top:18px">Everything Night Rx saves stays on this phone. Use Export in the count log to take counts elsewhere.</p>
    <p class="muted" data-version style="margin-top:6px">Version: checking</p>
  </div>`);
  view.append(form);
  // the offline copy is stored under the version name, so this shows what is really running
  const vEl = form.querySelector('[data-version]');
  (window.caches ? caches.keys() : Promise.resolve([])).then(keys => {
    const k = keys.find(n => n.startsWith('night-rx-'));
    vEl.textContent = k ? `Version ${k.slice(9, 15)}` : 'Version: not installed for offline use yet';
  }).catch(() => { vEl.textContent = 'Version unknown'; });
  root.append(view);

  const preview = form.querySelector('[data-preview]');
  const show = () => { preview.style.background = DOT_COLORS[ctx.settings.dotColor]; const d = Math.round(360 * (0.018 + 0.04 * ctx.settings.dotSize)); preview.style.width = preview.style.height = d + 'px'; };
  const save = patch => ctx.saveSettings(patch).then(show, e => ctx.toast(e.message, { error: true }));
  show();
  form.querySelector('[aria-label="Your name"]').addEventListener('input', e => save({ user: e.target.value.trim() }));
  for (const r of form.querySelectorAll('input[name="dot"]')) r.addEventListener('change', () => save({ dotColor: r.value }));
  form.querySelector('[aria-label="Dot size"]').addEventListener('input', e => save({ dotSize: Number(e.target.value) }));
  form.querySelector('[aria-label="Only count pills on the tray"]').addEventListener('change', e => save({ trayOnly: e.target.checked }));

  const status = form.querySelector('[data-catalog-status]'), input = form.querySelector('[data-catalog-input]');
  const showCount = n => { status.textContent = n ? `${n} drug${n === 1 ? '' : 's'} on your list.` : 'No drug list loaded yet.'; };
  form.querySelector('[data-catalog-btn]').addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const f = input.files[0]; input.value = '';
    if (!f) return;
    try {
      const list = importCatalog(parseCsv(await f.text()));
      if (!list.length) throw new Error('No rows with a valid NDC were found in that file.');
      await ctx.store.putCatalog(list);
      showCount(list.length); ctx.toast(`Loaded ${list.length} drugs`);
    } catch (e) { ctx.toast(e.message, { error: true }); }
  });
  showCount((await ctx.store.getCatalog()).length);
}
