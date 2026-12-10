// IV preparation check screen.
import { h, header } from './dom.js';
import { ivPrep } from '../calc/ivprep.js';
import { num, fmt, fmtTrim } from './ref.js';

export function render(root, _p, ctx) {
  const view = h('<div data-screen="ivprep"></div>');
  view.append(header('IV prep check', ctx));
  const f = h(`<form class="calc" autocomplete="off" onsubmit="return false"><div class="grid2">
    <label class="field"><span>Dose</span><span class="unit"><input type="number" inputmode="decimal" aria-label="Dose" data-dose><select aria-label="Dose unit" data-du><option>mg</option><option>g</option><option>units</option><option>mEq</option><option>mcg</option></select></span></label>
    <label class="field"><span data-conc-label>Vial concentration (mg/mL)</span><input type="number" inputmode="decimal" aria-label="Vial concentration" data-conc></label>
    <label class="field"><span>Bag volume (mL)</span><input type="number" inputmode="decimal" aria-label="Bag volume" data-bag></label>
    <label class="field"><span>Infusion time (min)</span><input type="number" inputmode="decimal" aria-label="Infusion time" data-min></label>
    <label class="field"><span>or rate (mL/hr)</span><input type="number" inputmode="decimal" aria-label="Rate" data-rate></label>
    <label class="field check-row"><input type="checkbox" checked aria-label="Add drug volume to bag" data-add><span>Add drug volume to the bag</span></label>
  </div></form>`);
  const out = h('<div data-ivprep-out class="calc-out" aria-live="polite"></div>');
  view.append(f, out);
  root.append(view);
  const q = s => f.querySelector(s);
  const update = () => {
    const unit = q('[data-du]').value;
    q('[data-conc-label]').textContent = `Vial concentration (${unit}/mL)`;
    const r = ivPrep({ dose: num(q('[data-dose]')), vialConc: num(q('[data-conc]')), bagVolume: num(q('[data-bag]')), minutes: num(q('[data-min]')), rate: num(q('[data-rate]')), includeDrugVolume: q('[data-add]').checked });
    if (!r) { out.innerHTML = '<p class="muted">Enter the dose and the vial concentration (same unit, per mL).</p>'; return; }
    out.innerHTML = `<div class="results">
      <div class="res"><span class="lbl">Draw up</span><span class="big">${fmtTrim(r.drawMl, 2)} mL</span></div>
      <div class="res"><span class="lbl">Total volume</span><span class="big">${r.totalMl ? fmtTrim(r.totalMl, 1) + ' mL' : '–'}</span></div>
      <div class="res"><span class="lbl">Final concentration</span><span class="big">${r.finalConc ? fmtTrim(r.finalConc, 3) : '–'}</span><span class="muted">${unit}/mL</span></div>
      <div class="res"><span class="lbl">Rate</span><span class="big">${r.rateMlHr ? fmt(r.rateMlHr, 1) + ' mL/hr' : '–'}</span><span class="muted">${r.minutes ? fmt(r.minutes, 0) + ' min' : ''}</span></div></div>
      <p class="muted">Dose and vial concentration must use the same unit (${unit} and ${unit}/mL). Arithmetic check only. Overfill and displacement are not included unless you add them to the volumes.</p>`;
  };
  f.addEventListener('input', update); f.addEventListener('change', update); update();
}
