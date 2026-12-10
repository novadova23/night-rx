// Reconstitution chart: the pharmacy's IV compounding stability guide, from the setup file.
import { h, esc, header } from './dom.js';
import { refNote, needPack } from './ref.js';

const FIELDS = [['recon', 'Reconstitute'], ['diluent', 'Diluent'], ['volume', 'Bag / concentration'], ['prep', 'Preparation'], ['risk', 'Risk level'], ['roomTemp', 'Room temp dating'], ['fridge', 'Refrigerated dating'], ['rate', 'Rate (mL/hr)'], ['time', 'Infusion time (min)'], ['reference', 'Source']];

export async function render(root, _p, ctx) {
  const view = h('<div data-screen="recon"></div>');
  view.append(header('Reconstitution', ctx));
  root.append(view);
  const pack = await ctx.store.getPack();
  if (!pack || !pack.recon) { view.append(needPack(ctx, 'The reconstitution chart')); return; }
  const R = pack.recon;
  const search = h('<label class="field"><span>Search</span><input type="search" aria-label="Search" placeholder="Drug name" autocomplete="off"></label>');
  const list = h('<div class="stack" data-recon-list></div>');
  view.append(refNote(R.source, R.year), search, list);
  const input = search.querySelector('input');
  const show = () => {
    const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const rows = R.rows.filter(r => words.every(w => r.drug.toLowerCase().includes(w)));
    list.replaceChildren(...rows.slice(0, 60).map(r => h(`<div class="card recon"><h3>${esc(r.drug)} <span class="muted">${esc(r.strength || '')}</span></h3>
      <dl>${FIELDS.filter(([k]) => r[k] && String(r[k]).toLowerCase() !== 'n/a').map(([k, l]) => `<dt>${l}</dt><dd>${esc(r[k])}</dd>`).join('')}</dl>
      ${r.comments ? `<p class="muted">${esc(r.comments)}</p>` : ''}</div>`)));
    if (!rows.length) list.append(h('<div class="empty">No drug matches that search.</div>'));
    else if (rows.length > 60) list.append(h(`<p class="muted">${rows.length - 60} more. Type more of the name to narrow it down.</p>`));
  };
  input.addEventListener('input', show); show();
}
