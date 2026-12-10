// Vancomycin helper: trough timing, and the reference protocol's tables (from the setup file).
import { h, esc, header, fmtShort } from './dom.js';
import { troughTimes, nomogramCell, adjustRows, loadingDose } from '../calc/vanc.js';
import { num, refNote, needPack } from './ref.js';

export async function render(root, _p, ctx) {
  const view = h('<div data-screen="vanc"></div>');
  view.append(header('Vancomycin', ctx));
  const timing = h(`<form class="calc" onsubmit="return false"><h2>Trough timing</h2><div class="grid2">
    <label class="field"><span>First dose</span><input type="datetime-local" aria-label="First dose" data-first></label>
    <label class="field"><span>Every (hours)</span><input type="number" inputmode="decimal" aria-label="Every (hours)" data-int></label>
  </div><div data-vanc-times class="calc-out"></div></form>`);
  view.append(timing);
  const t = s => timing.querySelector(s);
  const showTimes = () => {
    const first = t('[data-first]').value ? new Date(t('[data-first]').value).getTime() : NaN, iv = num(t('[data-int]'));
    const out = t('[data-vanc-times]');
    if (!(first > 0 && iv > 0)) { out.innerHTML = '<p class="muted">Enter the first dose time and the interval.</p>'; return; }
    const r = troughTimes(first, iv);
    out.innerHTML = `<div class="results"><div class="res pick"><span class="lbl">Draw trough</span><span class="big">${esc(fmtShort(r.trough))}</span><span class="muted">30 min before the 4th dose (${esc(fmtShort(r.fourthDose))})</span></div>
      <div class="res"><span class="lbl">If at goal, repeat</span><span class="big">${esc(fmtShort(r.repeat))}</span><span class="muted">3 days later, then twice weekly</span></div></div>`;
  };
  timing.addEventListener('input', showTimes); showTimes();

  const pack = await ctx.store.getPack();
  if (!pack || !pack.vanc) { view.append(needPack(ctx, 'The vancomycin protocol')); root.append(view); return; }
  const V = pack.vanc, goals = Object.keys(V.goals);
  const tables = h(`<form class="calc" onsubmit="return false"><h2>Protocol tables</h2><div class="grid2">
    <label class="field"><span>Goal trough</span><select aria-label="Goal trough" data-goal>${goals.map(g => `<option value="${esc(g)}">${esc(g)} mcg/mL</option>`).join('')}</select></label>
    <label class="field"><span>Actual weight (kg)</span><input type="number" inputmode="decimal" aria-label="Actual weight (kg)" data-w></label>
    <label class="field"><span>CrCl (mL/min)</span><input type="number" inputmode="decimal" aria-label="CrCl (mL/min)" data-c></label>
    <label class="field"><span>Measured trough</span><input type="number" inputmode="decimal" aria-label="Measured trough" data-tr></label>
  </div><div data-vanc-cell class="calc-out" aria-live="polite"></div></form>`);
  view.append(tables, refNote(V.source, V.year));
  root.append(view);
  const q = s => tables.querySelector(s);
  const show = () => {
    const w = num(q('[data-w]')), c = num(q('[data-c]')), tr = num(q('[data-tr]')), goal = q('[data-goal]').value, out = q('[data-vanc-cell]');
    const parts = [];
    if (w > 0) { const l = loadingDose(V, w); if (l) parts.push(`<div class="res"><span class="lbl">Loading dose band</span><span class="big">${esc(l.dose)}</span><span class="muted">from ${esc(l.min)} kg, when a load is indicated</span></div>`); }
    if (w > 0 && c >= 0 && Number.isFinite(c)) {
      const cell = nomogramCell(V, goal, w, c);
      parts.push(cell.dose
        ? `<div class="res pick"><span class="lbl">Maintenance (table)</span><span class="big">${esc(cell.dose)}</span><span class="muted">row ${esc(cell.row)} kg · CrCl ${esc(cell.band[0])}${cell.band[1] >= 999 ? '+' : '–' + esc(cell.band[1])}</span></div>`
        : `<div class="warn">${esc(cell.note)}</div>`);
    }
    if (tr >= 0 && Number.isFinite(tr)) {
      const rows = adjustRows(V, tr);
      parts.push(rows.length ? `<div class="card"><strong>Trough ${esc(tr)}${rows.length > 1 ? ' (on the line between two rows)' : ''}:</strong> ${rows.map(a => esc(a.text)).join('<br>')}</div>` : '<p class="muted">No adjustment row for that trough.</p>');
    }
    if (V.hdText) parts.push(`<p class="muted">Dialysis: ${esc(V.hdText)}</p>`);
    out.innerHTML = parts.length ? `<div class="results">${parts.join('')}</div>` : '<p class="muted">Enter weight and CrCl to see the table cell; enter a trough to see the adjustment row.</p>';
  };
  tables.addEventListener('input', show); tables.addEventListener('change', show); show();
}
