// App boot, screen router and transitions.
import { openStore } from './data/store.js';
import { paintIcons } from './ui/icons.js';
import * as home from './ui/home.js';
import * as camera from './ui/camera.js';
import * as result from './ui/result.js';
import * as log from './ui/log.js';
import * as settings from './ui/settings.js';
import * as product from './ui/product.js';
import * as soon from './ui/soon.js';

const SCREENS = { home, camera, result, log, settings, product, soon };
const el = document.getElementById('screen'), toastEl = document.getElementById('toast');
const stack = [];
let ctx, cleanup = null, toastTimer;

function toast(message, { error = false } = {}) {
  toastEl.textContent = message;
  toastEl.className = 'show' + (error ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.className = ''; }, error ? 5000 : 2200);
}

async function show(entry, direction) {
  if (cleanup) { try { cleanup(); } catch { /* screen already gone */ } cleanup = null; }
  el.dataset.transition = '';
  el.innerHTML = '';
  void el.offsetWidth;                       // restart the CSS animation
  el.dataset.transition = direction;
  el.scrollTop = 0;
  cleanup = (await SCREENS[entry.name].render(el, entry.params, ctx)) || null;
  paintIcons(el);
  for (const b of document.querySelectorAll('.bar [data-nav]')) {
    if (b.dataset.nav === entry.name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
}

/** Go to a screen. opts.root clears the history (used by the bottom bar); opts.replace swaps the current screen. */
export function navigate(name, params = {}, opts = {}) {
  const entry = { name, params };
  let direction = 'forward';
  if (opts.root) { direction = stack.length > 1 || (stack[0] && stack[0].name !== name) ? (name === 'home' ? 'back' : 'forward') : 'forward'; stack.length = 0; stack.push(entry); }
  else if (opts.replace) stack[stack.length - 1] = entry;
  else { stack.push(entry); try { history.pushState({ depth: stack.length }, ''); } catch { /* some embedded viewers forbid history changes; the on-screen back button still works */ } }
  return show(entry, direction);
}

export function back() {
  if (stack.length > 1) { stack.pop(); return show(stack[stack.length - 1], 'back'); }
  return navigate('home', {}, { root: true });
}

async function boot() {
  paintIcons(document);
  let store;
  try { store = await openStore(); } catch (e) { el.innerHTML = '<div class="warn">Night Rx could not open its storage on this phone. Close private browsing and reload.</div>'; return; }
  ctx = { store, navigate, back, toast, settings: await store.getSettings() };
  ctx.saveSettings = async patch => { Object.assign(ctx.settings, patch); await store.putSettings(patch); };
  for (const b of document.querySelectorAll('.bar [data-nav]')) b.addEventListener('click', () => navigate(b.dataset.nav, {}, { root: true }));
  window.addEventListener('popstate', () => { if (stack.length > 1) { stack.pop(); show(stack[stack.length - 1], 'back'); } });
  await navigate('home', {}, { root: true });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* offline install unavailable here; the app still works online */ });
}

boot();
