// Reference hub: dosing guides, protocol pages and the cross-reactivity chart.
import { h, header } from './dom.js';
import { menuItem, needPack } from './ref.js';

export async function render(root, _p, ctx) {
  const view = h('<div data-screen="refs"></div>');
  view.append(header('Reference', ctx));
  root.append(view);
  const pack = await ctx.store.getPack();
  if (!pack || (!pack.docs.length && !pack.xreact)) { view.append(needPack(ctx, 'Reference material')); return; }
  const list = h('<div class="stack"></div>');
  if (pack.xreact) list.append(menuItem('β-lactam cross-reactivity', 'Pick two drugs to compare side chains', () => ctx.navigate('xreact')));
  for (const d of pack.docs) list.append(menuItem(d.title, [d.source, d.year].filter(Boolean).join(', '), () => ctx.navigate('doc', { id: d.id })));
  view.append(list);
}
