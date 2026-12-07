// Tiny DOM helpers shared by the screens.
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);

/** Parse an HTML string into one element. Interpolate untrusted text with esc(). */
export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

const pad = n => String(n).padStart(2, '0');
export function fmtDate(ts) { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function fmtTime(ts) { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
export function fmtShort(ts) { const d = new Date(ts); return `${d.toLocaleString('en-US', { month: 'short' })} ${d.getDate()}, ${fmtTime(ts)}`; }

/** NDC 11 digits -> 5-4-2 with hyphens. */
export const fmtNdc = n => (n && n.length === 11 ? `${n.slice(0, 5)}-${n.slice(5, 9)}-${n.slice(9)}` : n || '');

export function header(title, ctx, { backButton = true, right = '' } = {}) {
  const el = h(`<div class="head">${backButton ? '<button type="button" class="back" aria-label="Back"><span class="ico" data-ico="back"></span></button>' : ''}<h1 class="grow">${esc(title)}</h1>${right}</div>`);
  if (backButton) el.querySelector('.back').addEventListener('click', () => ctx.back());
  return el;
}
