// Renal dosing reference: find a drug in the dosing guides from the setup file and open its page.
import { h, esc, header } from './dom.js';
import { refNote, needPack } from './ref.js';

export async function render(root, _p, ctx) {
  const view = h('<div data-screen="renal"></div>');
  view.append(header('Renal dosing reference', ctx));
  root.append(view);
  const pack = await ctx.store.getPack();
  const entries = [];
  for (const d of pack ? pack.docs : []) for (const [drug, page] of Object.entries(d.index || {})) entries.push({ drug, page, doc: d });
  if (!entries.length) { view.append(needPack(ctx, 'The renal dosing guides')); return; }
  entries.sort((a, b) => a.drug.localeCompare(b.drug));
  view.append(refNote('Stanford 2013 and Stony Brook 2015 guides', ''));
  const search = h('<label class="field"><span>Search</span><input type="search" aria-label="Search" placeholder="Drug name" autocomplete="off"></label>');
  const list = h('<div class="stack"></div>');
  view.append(search, list);
  const input = search.querySelector('input');
  const show = () => {
    const w = input.value.trim().toLowerCase();
    list.replaceChildren(...entries.filter(e => e.drug.toLowerCase().includes(w)).map(e => {
      const b = h(`<button type="button" class="rowbtn menu"><span><strong>${esc(e.drug)}</strong><br><span class="muted">${esc(e.doc.title)} · page ${e.page}</span></span></button>`);
      b.addEventListener('click', () => ctx.navigate('doc', { id: e.doc.id, page: e.page }));
      return b;
    }));
  };
  input.addEventListener('input', show); show();
}
