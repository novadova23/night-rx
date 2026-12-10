// Creatinine clearance calculator screen.
import { h, esc, header } from './dom.js';
import { crcl, toKg, toIn, toMgDl } from '../calc/crcl.js';
import { num, fmt } from './ref.js';

const NAMES = { actual: 'Actual weight', ideal: 'Ideal weight', adjusted: 'Adjusted weight' };

export function render(root, _p, ctx) {
  const view = h('<div data-screen="crcl"></div>');
  view.append(header('Creatinine clearance', ctx));
  const f = h(`<form class="calc" autocomplete="off" onsubmit="return false">
    <div class="grid2">
      <label class="field"><span>Age</span><input type="number" inputmode="decimal" aria-label="Age" data-age></label>
      <div class="field"><span>Sex</span><div class="seg"><label><input type="radio" name="sex" value="M" aria-label="Male"><span>Male</span></label><label><input type="radio" name="sex" value="F" aria-label="Female"><span>Female</span></label></div></div>
      <label class="field"><span>Height</span><span class="unit"><input type="number" inputmode="decimal" aria-label="Height" data-h><select aria-label="Height unit" data-hu><option value="in">in</option><option value="cm">cm</option></select></span></label>
      <label class="field"><span>Weight</span><span class="unit"><input type="number" inputmode="decimal" aria-label="Weight" data-w><select aria-label="Weight unit" data-wu><option value="kg">kg</option><option value="lb">lb</option></select></span></label>
      <label class="field"><span>Serum creatinine</span><span class="unit"><input type="number" inputmode="decimal" step="0.01" aria-label="Serum creatinine" data-scr><select aria-label="Creatinine unit" data-su><option value="mgdl">mg/dL</option><option value="umol">µmol/L</option></select></span></label>
      <label class="field"><span>SCr stable?</span><select aria-label="SCr stable" data-stable><option value="yes">Yes</option><option value="no">No</option></select></label>
      <label class="field"><span>Cap result</span><select aria-label="Cap result" data-cap><option value="">No cap</option><option value="125">125 mL/min</option><option value="150">150 mL/min</option></select></label>
      <label class="field"><span>Round low SCr up to</span><select aria-label="Round low SCr up to" data-round><option value="">Off</option><option value="0.8">0.8</option><option value="1">1.0</option></select></label>
    </div>
  </form>`);
  const out = h('<div data-crcl-out class="calc-out" aria-live="polite"></div>');
  view.append(f, out);
  root.append(view);
  const q = s => f.querySelector(s);
  const update = () => {
    const sex = f.querySelector('input[name="sex"]:checked')?.value;
    const r = crcl({
      age: num(q('[data-age]')), sex, heightIn: toIn(num(q('[data-h]')), q('[data-hu]').value), weightKg: toKg(num(q('[data-w]')), q('[data-wu]').value),
      scr: toMgDl(num(q('[data-scr]')), q('[data-su]').value), cap: Number(q('[data-cap]').value) || undefined, roundScr: Number(q('[data-round]').value) || undefined,
    });
    if (!r) { out.innerHTML = '<p class="muted">Fill in age, sex, height, weight and creatinine.</p>'; return; }
    const notes = [...r.notes];
    if (q('[data-stable]').value === 'no') notes.unshift('Creatinine is not stable: Cockcroft-Gault does not hold when renal function is changing.');
    out.innerHTML = `<div class="results">${['actual', 'ideal', 'adjusted'].map(k => `<div class="res${r.suggest === k ? ' pick' : ''}"${r.suggest === k ? ' data-suggested' : ''}>
        <span class="lbl">${NAMES[k]}${r.suggest === k ? ' <span class="badge">Suggested</span>' : ''}</span><span class="big">${fmt(r[k].crcl)}</span><span class="muted">mL/min · ${fmt(r[k].kg)} kg</span></div>`).join('')}</div>
      <p class="muted">IBW ${fmt(r.ibw)} kg · AdjBW ${fmt(r.adjbw)} kg · BMI ${fmt(r.bmi)} · SCr used ${+r.scrUsed.toFixed(2)} mg/dL</p>
      <p class="muted">Suggested weight: actual if below ideal weight, ideal up to 120% of ideal, adjusted above that.</p>
      ${notes.map(n => `<div class="warn">${esc(n)}</div>`).join('')}`;
  };
  f.addEventListener('input', update);
  f.addEventListener('change', update);
  update();
}
