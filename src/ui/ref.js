// Shared bits for the reference and calculator screens.
import { h, esc } from './dom.js';

export const CLIN_PHARM_URL = 'https://www.clinicalkey.com/pharmacology/';

/** "Reference only" line naming the source, shown on every reference screen. */
export function refNote(source, year) {
  const src = [source, year].filter(Boolean).join(', ');
  return h(`<p class="refnote">Reference only${src ? ` (${esc(src)})` : ''}. Verify in Clinical Pharmacology.</p>`);
}

/** Message for screens whose data comes from the setup file. */
export function needPack(ctx, what) {
  const el = h(`<div class="empty">${esc(what)} comes from your setup file. Load your setup file in Settings.<br><button type="button" class="btn" style="margin-top:12px">Open Settings</button></div>`);
  el.querySelector('button').addEventListener('click', () => ctx.navigate('settings', {}, { root: true }));
  return el;
}

/** A menu button: title and a muted line. */
export function menuItem(title, sub, onClick, ico = '') {
  const b = h(`<button type="button" class="rowbtn menu">${ico ? `<span class="ico" data-ico="${ico}"></span>` : ''}<span><strong>${esc(title)}</strong><br><span class="muted">${esc(sub)}</span></span></button>`);
  b.addEventListener('click', onClick);
  return b;
}

/** Number from an input, or NaN when empty. */
export const num = el => (el.value.trim() === '' ? NaN : Number(el.value));
export const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '–');
/** Up to d decimals, trailing zeros dropped (30, 2.5, 6.25). */
export const fmtTrim = (v, d = 2) => (Number.isFinite(v) ? String(+v.toFixed(d)) : '–');
