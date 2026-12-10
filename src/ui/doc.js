// A reference document from the setup file, shown page by page (pinch to zoom).
import { h, esc, header } from './dom.js';
import { refNote } from './ref.js';

export async function render(root, params, ctx) {
  const pack = await ctx.store.getPack(), d = pack && pack.docs.find(x => x.id === params.id);
  const view = h('<div data-screen="doc"></div>');
  view.append(header(d ? d.title : 'Reference', ctx));
  root.append(view);
  if (!d) { view.append(h('<div class="empty">This document is not in your setup file.</div>')); return; }
  view.append(refNote(d.source, d.year));
  const pages = h('<div class="pages"></div>');
  d.pages.forEach((src, i) => pages.append(h(`<figure class="page" id="page-${i + 1}"><img alt="${esc(d.title)}, page ${i + 1}" src="${esc(src)}" loading="lazy"><figcaption class="muted">Page ${i + 1} of ${d.pages.length}</figcaption></figure>`)));
  view.append(pages);
  if (params.page) requestAnimationFrame(() => view.querySelector(`#page-${params.page}`)?.scrollIntoView({ block: 'start' }));
}
