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
import * as iv from './ui/iv.js';
import * as crcl from './ui/crcl.js';
import * as ivprep from './ui/ivprep.js';
import * as vanc from './ui/vanc.js';
import * as recon from './ui/recon.js';
import * as refs from './ui/refs.js';
import * as doc from './ui/doc.js';
import * as renal from './ui/renal.js';
import * as xreact from './ui/xreact.js';
import * as contacts from './ui/contacts.js';

const SCREENS = { home, camera, result, log, settings, product, soon, iv, crcl, ivprep, vanc, recon, refs, doc, renal, xreact, contacts };
const el = document.getElementById('screen'), toastEl = document.getElementById('toast');
const stack = [];
let ctx, cleanup = null, toastTimer;

function toast(message, { error = false } = {}) {
  toastEl.textContent = message;
  toastEl.className = 'show' + (error ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.className = ''; }, error ? 5000 : 2200);
}

let navSeq = 0, lastLeaveWarning = 0;

async function show(entry, direction) {
  const mine = ++navSeq;
  if (cleanup) { try { cleanup(); } catch { /* screen already gone */ } cleanup = null; }
  const host = document.createElement('div');
  host.className = 'host';
  el.dataset.transition = '';
  el.replaceChildren(host);
  void el.offsetWidth;                       // restart the CSS animation
  el.dataset.transition = direction;
  el.scrollTop = 0;
  const done = (await SCREENS[entry.name].render(host, entry.params, ctx)) || null;
  if (mine !== navSeq) { if (done) { try { done(); } catch { /* nothing to release */ } } return; }   // the user already moved on
  cleanup = done;
  paintIcons(host);
  for (const b of document.querySelectorAll('.bar [data-nav]')) {
    if (b.dataset.nav === entry.name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
}

/** An unsaved count is only abandoned on a second tap. Returns true when leaving is allowed. */
function mayLeave() {
  if (!ctx || !ctx.unsaved || Date.now() - lastLeaveWarning < 4000) { if (ctx) ctx.unsaved = false; return true; }
  lastLeaveWarning = Date.now();
  toast('This count is not saved. Tap again to leave without saving.');
  return false;
}

/** Go to a screen. opts.root clears the history (used by the bottom bar); opts.replace swaps the current screen. */
export function navigate(name, params = {}, opts = {}) {
  if (!opts.force && !mayLeave()) return Promise.resolve();
  const entry = { name, params };
  let direction = 'forward';
  if (opts.root) { direction = stack.length > 1 || (stack[0] && stack[0].name !== name) ? (name === 'home' ? 'back' : 'forward') : 'forward'; stack.length = 0; stack.push(entry); }
  else if (opts.replace) stack[stack.length - 1] = entry;
  else { stack.push(entry); try { history.pushState({ depth: stack.length }, ''); } catch { /* some embedded viewers forbid history changes; the on-screen back button still works */ } }
  return show(entry, direction);
}

export function back() {
  if (!mayLeave()) return Promise.resolve();
  if (stack.length > 1) { stack.pop(); return show(stack[stack.length - 1], 'back'); }
  return navigate('home', {}, { root: true });
}

async function boot() {
  paintIcons(document);
  let store;
  try { store = await openStore(); } catch (e) { el.innerHTML = '<div class="warn">Night Rx could not open its storage on this phone. Close private browsing and reload.</div>'; return; }
  ctx = { store, navigate, back, toast, unsaved: false, settings: await store.getSettings() };
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // ask the browser not to evict the log
  ctx.saveSettings = async patch => { Object.assign(ctx.settings, patch); await store.putSettings(patch); };
  for (const b of document.querySelectorAll('.bar [data-nav]')) b.addEventListener('click', () => navigate(b.dataset.nav, {}, { root: true }));
  window.addEventListener('popstate', () => { if (stack.length > 1) { stack.pop(); show(stack[stack.length - 1], 'back'); } });
  await navigate('home', {}, { root: true });
  if ('serviceWorker' in navigator) {
    // a new version takes over as soon as it has downloaded; reload once so the screen runs it (not on first install)
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading || (ctx && ctx.unsaved)) return;
      reloading = true; location.reload();
    });
    navigator.serviceWorker.register('sw.js').then(reg => {
      // home-screen apps on iPhone can sit open for days; look for an update whenever the app comes back
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => { /* offline install unavailable here; the app still works online */ });
  }
}

boot();
