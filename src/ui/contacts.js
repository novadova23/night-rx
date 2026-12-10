// Contacts: numbers from the setup file plus any added on the phone. Tap to call.
import { h, esc, header } from './dom.js';

const tel = n => 'tel:' + String(n).replace(/[^\d+]/g, '');

export async function render(root, _p, ctx) {
  const view = h('<div data-screen="contacts"></div>');
  view.append(header('Contacts', ctx));
  root.append(view);
  const pack = await ctx.store.getPack();
  const draw = () => {
    view.querySelectorAll('[data-list],[data-add],.empty').forEach(e => e.remove());
    const mine = ctx.settings.contacts || [], all = [...(pack ? pack.contacts : []), ...mine.map((c, i) => ({ ...c, mine: i }))];
    const list = h('<div class="stack" data-list></div>');
    for (const c of all) {
      const body = `<span class="ico" data-ico="${c.kind === 'fax' ? 'share' : 'phone'}"></span><span><strong>${esc(c.label)}</strong><br><span class="muted">${esc(c.number)}${c.kind === 'fax' ? ' · fax' : ''}</span></span>`;
      // faxes are shown, not dialled
      const row = h(`<div class="contact">${c.kind === 'fax' ? `<div class="rowbtn menu">${body}</div>` : `<a class="rowbtn menu" href="${tel(c.number)}">${body}</a>`}${c.mine !== undefined ? '<button type="button" class="chip-btn" aria-label="Remove ' + esc(c.label) + '"><span class="ico" data-ico="trash"></span></button>' : ''}</div>`);
      row.querySelector('button')?.addEventListener('click', async () => { const next = mine.filter((_, i) => i !== c.mine); await ctx.saveSettings({ contacts: next }); draw(); });
      list.append(row);
    }
    if (!all.length) view.append(h('<div class="empty">No numbers yet. Add one below, or load your setup file in Settings.</div>'));
    const add = h(`<form class="card" data-add><h2 style="margin-top:0">Add a number</h2>
      <label class="field"><span>Name</span><input type="text" aria-label="Contact name" required></label>
      <label class="field"><span>Number</span><input type="tel" aria-label="Contact number" required></label>
      <label class="check-row"><input type="checkbox" aria-label="This is a fax number"><span>Fax number</span></label>
      <button class="btn" style="width:100%;margin-top:8px">Add</button></form>`);
    add.addEventListener('submit', async e => {
      e.preventDefault();
      const [n, num, fax] = add.querySelectorAll('input');
      if (!n.value.trim() || !num.value.trim()) { ctx.toast('Enter a name and a number.', { error: true }); return; }
      await ctx.saveSettings({ contacts: [...mine, { label: n.value.trim(), number: num.value.trim(), kind: fax.checked ? 'fax' : 'phone' }] });
      draw();
    });
    view.append(list, add);
    import('./icons.js').then(m => m.paintIcons(view));
  };
  draw();
}
