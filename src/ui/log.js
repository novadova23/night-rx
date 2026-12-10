// Count log: history per drug, a detail view with the dotted photo, and exports.
import { h, esc, header, fmtShort, fmtNdc } from './dom.js';
import { countsToCsv, countsToBookCsv, flagChanges, drugLabel } from '../export/csv.js';
import { printRecords } from '../export/print.js';
import { DOT_COLORS, dotDiameter } from './photo.js';

export async function render(root, params, ctx) {
  return params.open ? detail(root, params.open, ctx) : list(root, ctx);
}

async function list(root, ctx) {
  const view = h('<div data-screen="log"></div>');
  view.append(header('Count log', ctx, { right: '<button type="button" class="btn" data-export>Export</button>' }));
  const records = await ctx.store.listCounts(), flags = flagChanges(records);
  const catalog = await ctx.store.getCatalog(), books = catalog.filter(c => c.book);
  const sheet = h(`<div class="sheet" data-export-sheet hidden>
    <label class="check-row"><input type="checkbox" checked data-photos><span>Include photos in the PDF</span></label>
    ${books.length ? '<button type="button" class="btn" data-books>Count books (CSV)</button>' : ''}<button type="button" class="btn" data-csv>Spreadsheet (CSV)</button><button type="button" class="btn" data-pdf>PDF or print</button></div>`);
  view.append(sheet);
  view.querySelector('[data-export]').addEventListener('click', () => { sheet.hidden = !sheet.hidden; });
  sheet.querySelector('[data-csv]').addEventListener('click', () => shareCsv(countsToCsv(records), 'counts', ctx));
  sheet.querySelector('[data-books]')?.addEventListener('click', () => shareCsv(countsToBookCsv(records, catalog), 'count-books', ctx));
  sheet.querySelector('[data-pdf]').addEventListener('click', async () => {
    try { await printRecords(records, ctx.store, { photos: sheet.querySelector('[data-photos]').checked }); } catch (e) { ctx.toast('Could not prepare the PDF. ' + e.message, { error: true }); }
  });

  if (!records.length) view.append(h('<div class="empty" style="margin-top:14px">No counts saved yet.</div>'));
  const groups = new Map();
  for (const r of records) { const k = r.ndc || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  // count-book order when the setup file has books, otherwise A-Z
  const pos = new Map(books.map((c, i) => [c.ndc, i]));
  const order = [...groups.keys()].sort((a, b) => (a === '' ? -1 : b === '' ? 1 : (pos.get(a) ?? 1e9) - (pos.get(b) ?? 1e9) || drugLabel(groups.get(a)[0]).localeCompare(drugLabel(groups.get(b)[0]))));
  for (const k of order) {
    const list = groups.get(k), g = h(`<section class="group" data-group><h2>${k ? esc(drugLabel(list[0])) : 'Unlabeled counts'}</h2>${k && /^\d{11}$/.test(k) ? `<p class="muted">NDC ${esc(fmtNdc(k))}</p>` : ''}<div class="rows"></div></section>`);
    for (const r of list) {
      const was = flags.get(r.id);
      const b = h(`<button type="button" class="rowbtn${was !== undefined ? ' flag' : ''}" data-row><span>${esc(fmtShort(r.ts))}${r.user ? ' · ' + esc(r.user) : ''}</span><span class="n">${r.count}</span>
        <span class="muted">${was !== undefined ? `<span class="was">was ${was}</span> ` : ''}${r.forced ? `<span class="was">${esc(r.forced)} photo</span> ` : ''}${esc(r.memo || '')}</span></button>`);
      b.addEventListener('click', () => ctx.navigate('log', { open: r.id }));
      g.querySelector('.rows').append(b);
    }
    view.append(g);
  }
  root.append(view);
}

async function shareCsv(text, kind, ctx) {
  const d = new Date(), name = `night-rx-${kind}-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.csv`;
  const file = new File([text], name, { type: 'text/csv' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Night Rx counts' }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'), url = URL.createObjectURL(file);
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  ctx.toast('Spreadsheet saved to your downloads');
}

async function detail(root, id, ctx) {
  const all = await ctx.store.listCounts(), r = all.find(x => x.id === id);
  const view = h('<div data-screen="log" data-detail></div>');
  if (!r) { view.append(header('Count', ctx), h('<div class="empty">This count is no longer saved.</div>')); root.append(view); return; }
  view.append(header(r.ndc ? drugLabel(r) : 'Unlabeled count', ctx));
  const urls = [], blob = r.photoKey ? await ctx.store.getImage(r.photoKey) : null;
  if (blob) {
    const stage = h('<div class="stage"><img alt="Tray photo"></div>'), u = URL.createObjectURL(blob);
    urls.push(u); stage.querySelector('img').src = u;
    view.append(stage);
    const place = () => {
      for (const d of stage.querySelectorAll('.dot')) d.remove();
      stage.style.setProperty('--dot', dotDiameter(stage.clientWidth || 360, ctx.settings.dotSize) + 'px');
      stage.style.setProperty('--dot-color', DOT_COLORS[ctx.settings.dotColor] || DOT_COLORS.teal);
      for (const p of r.pills || []) { const d = document.createElement('div'); d.className = 'dot' + (p.doubtful ? ' doubt' : '') + (p.manual ? ' manual' : ''); d.style.left = (p.x / r.width * 100) + '%'; d.style.top = (p.y / r.height * 100) + '%'; stage.append(d); }
    };
    place();
  }
  view.append(h(`<div class="tally"><span class="muted">${esc(fmtShort(r.ts))}${r.user ? ' · ' + esc(r.user) : ''}${r.ndc && /^\d{11}$/.test(r.ndc) ? '<br>NDC ' + esc(fmtNdc(r.ndc)) : ''}</span><span class="n">${r.count}</span></div>`));
  if (r.forced) view.append(h(`<div class="warn">Counted anyway from a ${esc(r.forced)} photo.</div>`));
  if (r.memo) view.append(h(`<div class="card">${esc(r.memo)}</div>`));

  // assign or change the drug
  const assign = h(`<div class="stack"><label class="field" style="margin-top:0"><span>${r.ndc ? 'Change the drug' : 'Assign a drug'}</span><input type="text" aria-label="${r.ndc ? 'Change the drug' : 'Assign a drug'}" autocomplete="off" placeholder="Start typing a drug name"></label><div data-matches class="stack" style="margin-top:0"></div></div>`);
  view.append(assign);
  const input = assign.querySelector('input'), matches = assign.querySelector('[data-matches]');
  const known = new Map();
  for (const c of await ctx.store.getCatalog()) known.set(c.ndc, c);
  for (const x of all) if (x.ndc && x.product && !known.has(x.ndc)) known.set(x.ndc, { ndc: x.ndc, name: x.product.name, strength: x.product.strength || '' });
  const pick = async p => {
    try { await ctx.store.updateCount(r.id, { ndc: p.ndc, product: { name: p.name, strength: p.strength } }); ctx.navigate('log', { open: r.id }, { replace: true }); }
    catch (e) { ctx.toast(e.message, { error: true }); }
  };
  input.addEventListener('input', () => {
    matches.innerHTML = '';
    const q = input.value.trim().toLowerCase(); if (q.length < 2) return;
    for (const p of [...known.values()].filter(c => c.name.toLowerCase().includes(q)).slice(0, 6)) {
      const b = h(`<button type="button" class="btn" style="text-align:left">${esc(p.name)} ${esc(p.strength)}</button>`);
      b.addEventListener('click', () => pick(p)); matches.append(b);
    }
    const typed = input.value.trim(), b = h(`<button type="button" class="btn" style="text-align:left">Use “${esc(typed)}” as typed</button>`);
    b.addEventListener('click', () => pick({ ndc: 'NAME' + typed.toLowerCase(), name: typed, strength: '' })); matches.append(b);
  });

  const del = h('<button type="button" class="btn danger" style="margin-top:14px;width:100%">Delete</button>');
  let armed = false, timer;
  del.addEventListener('click', async () => {
    if (!armed) { armed = true; del.textContent = 'Tap again to delete'; timer = setTimeout(() => { armed = false; del.textContent = 'Delete'; }, 4000); return; }
    clearTimeout(timer);
    try { await ctx.store.deleteCount(r.id); ctx.toast('Count deleted'); ctx.back(); } catch (e) { ctx.toast(e.message, { error: true }); }
  });
  view.append(del);
  root.append(view);
  return () => urls.forEach(u => URL.revokeObjectURL(u));
}
