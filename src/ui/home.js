// Home: tiles in the order the night runs, plus the most recent counts.
import { h, esc, header, fmtShort } from './dom.js';

const TILES = [
  { label: 'IV tools', ico: 'drop', soon: 'Renal dosing, vancomycin and IV prep math arrive once the pharmacy protocols are loaded.' },
  { label: 'Reconstitution', ico: 'flask', soon: 'Emergency IV reconstitution directions arrive once the pharmacy chart is loaded.' },
  { label: 'Reference', ico: 'book', soon: 'Quick reference tables arrive in the next phase.' },
  { label: 'Contacts', ico: 'phone', soon: 'Pharmacy, facility and emergency numbers arrive in the next phase.' },
];

export async function render(root, _params, ctx) {
  const view = h('<div data-screen="home"></div>');
  view.append(header('Night Rx', ctx, { backButton: false, right: '<span class="badge wait" data-offline-badge>Getting ready</span>' }));

  const tiles = h('<div class="tiles"></div>');
  for (const t of TILES) {
    const b = h(`<button type="button" class="tile"><span class="ico" data-ico="${t.ico}"></span><span>${esc(t.label)}</span><span class="badge soon">Soon</span></button>`);
    b.addEventListener('click', () => ctx.navigate('soon', { title: t.label, text: t.soon }));
    tiles.append(b);
  }
  const logTile = h('<button type="button" class="tile wide"><span class="ico" data-ico="list"></span><span>Count log</span></button>');
  logTile.addEventListener('click', () => ctx.navigate('log'));
  tiles.append(logTile);
  view.append(tiles);

  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (!standalone) view.append(h('<div class="warn" style="margin-top:12px">For offline use and to keep your counts safe, open this page in Safari, tap Share, then Add to Home Screen. Counts saved in a browser tab can be cleared by the phone.</div>'));
  view.append(h('<h2>Recent counts</h2>'));
  const strip = h('<div class="recent" data-recent></div>');
  view.append(strip);
  root.append(view);

  const urls = [];
  const counts = (await ctx.store.listCounts()).slice(0, 8);
  if (!counts.length) strip.replaceWith(h('<div class="empty" data-recent>No counts yet. Tap the round button to count a tray.</div>'));
  for (const c of counts) {
    const blob = c.photoKey ? await ctx.store.getImage(c.photoKey + ':thumb') : null;
    const item = h(`<button type="button" class="recent-item" aria-label="Count of ${c.count}, ${esc(fmtShort(c.ts))}">${blob ? '<img alt="">' : '<span class="ph"></span>'}<span class="n">${c.count}</span></button>`);
    if (blob) { const u = URL.createObjectURL(blob); urls.push(u); item.querySelector('img').src = u; }
    item.addEventListener('click', () => ctx.navigate('log', { open: c.id }));
    strip.append(item);
  }

  const badge = view.querySelector('[data-offline-badge]');
  if ('serviceWorker' in navigator) navigator.serviceWorker.ready.then(() => { badge.textContent = 'Offline ready'; badge.classList.remove('wait'); });
  else badge.textContent = 'Online only';
  return () => urls.forEach(u => URL.revokeObjectURL(u));
}
