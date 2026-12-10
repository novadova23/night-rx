// β-lactam side-chain cross-reactivity: pick two drugs.
import { h, esc, header } from './dom.js';
import { refNote, needPack } from './ref.js';

const MEAN = {
  X: ['avoid', 'Avoid', 'Cross-reaction likely: identical R1 or R2 side chain.'],
  '!': ['caution', 'Caution', 'Cross-reaction less likely: similar R1 or R2 side chain.'],
  '': ['ok', 'No shared side chain', 'Cross-reaction least likely: dissimilar side chains.'],
};

export async function render(root, _p, ctx) {
  const view = h('<div data-screen="xreact"></div>');
  view.append(header('β-lactam cross-reactivity', ctx));
  root.append(view);
  const pack = await ctx.store.getPack();
  if (!pack || !pack.xreact) { view.append(needPack(ctx, 'The cross-reactivity chart')); return; }
  const X = pack.xreact, opts = X.drugs.map(d => `<option>${esc(d)}</option>`).join('');
  const f = h(`<form class="calc" onsubmit="return false"><div class="grid2">
    <label class="field"><span>Allergy to</span><select aria-label="First drug" data-a><option value="">Choose</option>${opts}</select></label>
    <label class="field"><span>Considering</span><select aria-label="Second drug" data-b><option value="">Choose</option>${opts}</select></label>
  </div><div data-xreact-out class="calc-out"></div></form>`);
  view.append(f, refNote(X.source, X.year));
  if (X.footnotes) view.append(h(`<ul class="muted small">${X.footnotes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>`));
  const show = () => {
    const a = X.drugs.indexOf(f.querySelector('[data-a]').value), b = X.drugs.indexOf(f.querySelector('[data-b]').value), out = f.querySelector('[data-xreact-out]');
    if (a < 0 || b < 0) { out.innerHTML = '<p class="muted">Choose two drugs.</p>'; return; }
    if (a === b) { out.innerHTML = '<div class="warn">Same drug.</div>'; return; }
    const [cls, label, text] = MEAN[X.m[a][b]] || MEAN[''];
    out.innerHTML = `<div class="verdict ${cls}"><strong>${label}</strong><br>${text}</div>`;
  };
  f.addEventListener('change', show); show();
}
