// Count result: the photo with a dot on every pill, tap to fix, memo, save.
import { h, esc, header, fmtDate, fmtTime, fmtNdc } from './dom.js';
import { paintIcons } from './icons.js';
import { decodePhoto, canvasToBlob, scaled, DOT_COLORS, dotDiameter } from './photo.js';
import { countInWorker } from './counter.js';
import { fetchDailyMedImage } from '../data/lookup.js';

const WHY = {
  lighting: 'The lighting in this photo is unusual.', 'many-doubtful': 'Many pills were hard to tell apart.', area: 'The count and the amount of pill material do not agree.',
  dark: 'This photo was too dark to count reliably.', blurry: 'This photo was too blurry to count reliably.', bright: 'This photo was too bright to count reliably.',
};

const REJECT = {
  dark: ['This photo is too dark', 'Turn on more light or move away from your own shadow, then retake.'],
  blurry: ['This photo is blurry', 'Hold the phone still for a moment, then retake.'],
  bright: ['This photo is too bright', 'Glare is washing out the pills. Tilt the phone or the tray away from the light, then retake.'],
  'no-tray': ['No tray found in this photo', 'Fit the whole blue tray in the frame, then retake.'],
};

export async function render(root, params, ctx) {
  const { blob, scan } = params, product = scan && scan.product, now = Date.now();
  const view = h('<div data-screen="result" data-count-state="counting"></div>');
  view.append(header('Count', ctx));
  if (scan) {
    const last = product ? (await ctx.store.listCounts({ ndc: product.ndc }))[0] : null;
    view.append(h(`<div class="card product"><div class="thumb" data-bottle><span class="ico" data-ico="barcode"></span></div><div>
      <div class="name">${product ? `${esc(product.name)} ${esc(product.strength)}` : 'Unlisted product'}</div>
      <div class="muted">NDC ${esc(product ? fmtNdc(product.ndc) : scan.candidates[0] || scan.upc)}</div>
      ${last ? `<div class="muted" style="color:var(--teal-light)">Last count ${last.count} · ${esc(fmtDate(last.ts))}</div>` : ''}</div></div>`));
  }
  const urls = [];
  if (product) {
    // bottle picture: kept on the phone once seen; fetched from DailyMed when there is signal
    const key = 'bottle:' + product.ndc, slot = view.querySelector('[data-bottle]');
    const showBottle = b => { const u = URL.createObjectURL(b); urls.push(u); slot.innerHTML = '<img alt="Stock bottle label">'; slot.firstChild.src = u; };
    ctx.store.getImage(key).then(async have => {
      if (have) return showBottle(have);
      if (!navigator.onLine) return;
      for (const ndc of [...scan.candidates, fmtNdc(product.ndc)]) {
        const img = await fetchDailyMedImage(ndc);
        if (img) { try { await ctx.store.putImage(key, img); } catch { /* still show it */ } if (slot.isConnected) showBottle(img); return; }
      }
    }).catch(() => {});
  }
  const stage = h('<div class="stage" data-stage></div>');
  const tally = h(`<div class="tally"><span class="muted">${esc(fmtDate(now))} ${esc(fmtTime(now))}${ctx.settings.user ? ' · ' + esc(ctx.settings.user) : ''}</span><span><span class="check" data-check></span> <span class="n" data-count>0</span></span></div>`);
  const status = h('<div class="card" data-status><span class="spinner"></span>Counting</div>');
  const body = h(`<div class="stack" hidden>
    <label class="field" style="margin-top:0"><span>Memo</span><textarea rows="2" aria-label="Memo" placeholder="Partial bottle, recount, anything worth noting"></textarea></label>
    <div class="row"><button type="button" class="btn" data-retake>Retake</button><button type="button" class="btn primary" data-save>Save count</button></div></div>`);
  const caution = h('<div class="warn" data-uncertain hidden style="margin-top:10px"></div>');
  view.append(stage, tally, caution, status, body);
  root.append(view);

  let forced = null;
  const retake = () => { ctx.unsaved = false; ctx.navigate('camera', { scan }, { replace: true }); };
  body.querySelector('[data-retake]').addEventListener('click', retake);

  let photo = params.photo;
  try { if (!photo) photo = await decodePhoto(blob); }
  catch { view.dataset.countState = 'error'; status.className = 'warn'; status.textContent = 'This file could not be opened as a photo.'; return; }
  const { canvas, imageData } = photo, W = canvas.width, H = canvas.height;
  stage.append(canvas);
  const eye = h('<button type="button" class="eye" aria-label="Show or hide dots" aria-pressed="true"><span class="ico" data-ico="eye"></span></button>');
  let pills = [];
  const countEl = tally.querySelector('[data-count]'), checkEl = tally.querySelector('[data-check]');

  function paint() {
    for (const d of stage.querySelectorAll('.dot')) d.remove();
    const size = dotDiameter(stage.clientWidth, ctx.settings.dotSize);
    stage.style.setProperty('--dot', size + 'px');
    stage.style.setProperty('--dot-color', DOT_COLORS[ctx.settings.dotColor] || DOT_COLORS.teal);
    for (const p of pills) {
      const d = document.createElement('div');
      d.className = 'dot' + (p.doubtful ? ' doubt' : '') + (p.manual ? ' manual' : '');
      d.style.left = (p.x / W * 100) + '%'; d.style.top = (p.y / H * 100) + '%';
      stage.append(d);
    }
    countEl.textContent = pills.length;
    const doubt = pills.filter(p => p.doubtful).length;
    checkEl.textContent = doubt ? `${doubt} to check` : '';
  }

  stage.addEventListener('click', e => {
    if (view.dataset.countState !== 'done' || e.target.closest('.eye')) return;
    const r = stage.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H;
    const reach = Math.max(9, 0.6 * dotDiameter(r.width, ctx.settings.dotSize)) / r.width * W;   // only a tap on the dot itself removes it
    let best = -1, bd = reach;
    pills.forEach((p, i) => { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = i; } });
    if (best >= 0) pills.splice(best, 1); else pills.push({ x, y, doubtful: false, manual: true });
    ctx.unsaved = true;
    paint();
    countEl.classList.remove('pop'); void countEl.offsetWidth; countEl.classList.add('pop');
  });
  eye.addEventListener('click', () => { const hidden = stage.classList.toggle('hide-dots'); eye.setAttribute('aria-pressed', String(!hidden)); });

  async function run(force) {
    view.dataset.countState = 'counting';
    status.className = 'card'; status.hidden = false; status.innerHTML = '<span class="spinner"></span>Counting';
    let out;
    try { out = await countInWorker(imageData, { trayOnly: ctx.settings.trayOnly, force }); }
    catch (err) { view.dataset.countState = 'error'; status.className = 'warn'; status.textContent = `Counting failed: ${err.message} You can retake the photo.`; body.hidden = false; body.querySelector('[data-save]').hidden = true; return; }
    if (!out.quality.ok) {
      const [title, tip] = REJECT[out.quality.reason];
      view.dataset.countState = 'rejected';
      status.className = 'warn';
      status.innerHTML = `<strong>${esc(title)}</strong><br>${esc(tip)}<div class="row" style="margin-top:10px"><button type="button" class="btn" data-again>Retake</button>${out.quality.reason === 'no-tray' ? '' : '<button type="button" class="btn" data-force>Count anyway</button>'}</div>`;
      status.querySelector('[data-again]').addEventListener('click', retake);
      status.querySelector('[data-force]')?.addEventListener('click', () => { forced = out.quality.reason; run(true); });
      return;
    }
    pills = out.result.pills.map(p => ({ x: p.x, y: p.y, doubtful: p.doubtful, manual: false }));
    status.hidden = pills.length > 0;
    if (!pills.length) { status.className = 'warn'; status.textContent = 'No pills found. Tap the photo to add dots by hand, or retake.'; }
    const why = [...(forced ? [forced] : []), ...(out.result.uncertain || [])].map(k => WHY[k]).filter(Boolean);
    caution.hidden = !why.length;
    caution.textContent = why.length ? `${why.join(' ')} Check every dot before saving.` : '';
    ctx.unsaved = true;
    body.hidden = false;
    stage.append(h('<div class="stage-hint">Tap to add or remove a dot</div>'), eye);
    paintIcons(stage);
    paint();
    // count ticks up as the dots land
    const total = pills.length, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, t0 = performance.now();
    if (!reduce && total) await new Promise(done => { const step = t => { const k = Math.min(1, (t - t0) / 420); countEl.textContent = Math.round(total * k); if (k < 1) requestAnimationFrame(step); else done(); }; requestAnimationFrame(step); });
    countEl.textContent = pills.length;
    view.dataset.countState = 'done';
  }

  const saveBtn = body.querySelector('[data-save]'), clientId = (crypto.randomUUID ? crypto.randomUUID() : String(now) + Math.random());
  let saving = false;
  saveBtn.addEventListener('click', async () => {
    if (saving) return;
    saving = true; saveBtn.disabled = true;
    try {
      const photoKey = 'photo:' + clientId;
      await ctx.store.putImage(photoKey, await canvasToBlob(scaled(canvas, 1600)));
      await ctx.store.putImage(photoKey + ':thumb', await canvasToBlob(scaled(canvas, 176, true), 'image/jpeg', 0.8));
      await ctx.store.saveCount({ clientId, ts: now, user: ctx.settings.user, count: pills.length, memo: body.querySelector('textarea').value.trim(),
        ndc: product ? product.ndc : null, product: product ? { name: product.name, strength: product.strength } : null, upc: scan ? scan.upc : null,
        photoKey, width: W, height: H, forced, pills: pills.map(p => ({ x: Math.round(p.x), y: Math.round(p.y), doubtful: p.doubtful, manual: p.manual })) });
      ctx.unsaved = false;
      ctx.toast('Count saved');
      ctx.navigate('home', {}, { root: true });
    } catch (err) { saving = false; saveBtn.disabled = false; ctx.toast(err.message || 'Could not save this count.', { error: true }); }
  });

  run(false);
  const onResize = () => paint();
  addEventListener('resize', onResize);
  return () => { ctx.unsaved = false; removeEventListener('resize', onResize); urls.forEach(u => URL.revokeObjectURL(u)); };
}
