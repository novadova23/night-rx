// Camera: live viewfinder with a shutter, a photo picker as fallback, and bottle barcode pick-up.
import { h, esc } from './dom.js';
import { paintIcons } from './icons.js';
import { decodeBarcode, ndcCandidatesFromUpc } from '../scan/barcode.js';
import { resolveScan } from '../data/lookup.js';
import { photoQuality } from '../count/quality.js';
import { canvasToBlob, decodePhoto, DOT_COLORS, dotDiameter, coverRect } from './photo.js';
import { createLiveCounter } from './counter.js';
import { LIVE_SIDE } from '../count/mask.js';

const LIVE_GAP_MS = 350;   // rest between live counts

export async function render(root, params, ctx) {
  const view = h(`<div data-screen="camera" class="cam">
    <div class="cam-top"><span style="width:48px"></span>
      <div class="seg mode-seg" role="radiogroup" aria-label="Count mode"><label><input type="radio" name="mode" value="photo" aria-label="Photo"><span>Photo</span></label><label><input type="radio" name="mode" value="live" aria-label="Live"><span>Live</span></label></div>
      <button type="button" class="round" aria-label="Switch camera"><span class="ico" data-ico="rotate"></span></button></div>
    <div class="cam-view"><video playsinline webkit-playsinline muted></video><canvas class="cam-live" aria-hidden="true"></canvas><div class="cam-msg" hidden></div><button type="button" class="cam-tap" hidden>Tap to start the camera</button><div class="live-count" data-live-count aria-live="polite" hidden><span data-n>–</span><span class="muted" data-doubt></span></div><div class="scan-chip" hidden></div></div>
    <p class="cam-prompt">Scan the bottle or count the pills</p>
    <div class="sheet" data-help hidden><strong>For a good count</strong><ul><li>Spread the pills in one layer on the blue tray.</li><li>Hold the phone flat above the tray so the whole tray shows.</li><li>Tilt away from bright glare if you can.</li><li>To log a count under a drug, point at the bottle's barcode first.</li></ul></div>
    <div class="cam-controls">
      <button type="button" class="round" aria-label="Choose a photo"><span class="ico" data-ico="camera"></span></button>
      <button type="button" class="shutter" aria-label="Take photo"></button>
      <button type="button" class="round" aria-label="Help"><span class="ico" data-ico="help"></span></button>
    </div>
    <input type="file" accept="image/*" data-photo-input hidden>
  </div>`);
  root.append(view);
  const video = view.querySelector('video'), live2d = view.querySelector('.cam-live'), tap = view.querySelector('.cam-tap'), msg = view.querySelector('.cam-msg'), chip = view.querySelector('.scan-chip'), input = view.querySelector('[data-photo-input]');
  let stream = null, facing = 'environment', scan = params.scan || null, timer = null, gone = false, busy = false;
  // live mode: the counter runs on small frames in its own worker; dots are kept as fractions of the frame
  let liveOn = ctx.settings.countMode === 'live', liveDots = null, liveCounter = null, liveBusy = false, liveTimer = null;
  const badge = view.querySelector('[data-live-count]'), prompt = view.querySelector('.cam-prompt');
  view.querySelector(`input[name="mode"][value="${liveOn ? 'live' : 'photo'}"]`).checked = true;

  const showScan = () => {
    if (!scan) { chip.hidden = true; return; }
    chip.hidden = false;
    const label = scan.product ? `${esc(scan.product.name)} ${esc(scan.product.strength)}` : scan.looking ? 'Barcode read. Looking it up' : `Barcode read (NDC ${esc(scan.candidates[0] || scan.upc)}). Not on your list.`;
    chip.innerHTML = `<span class="ico" data-ico="barcode"></span><span class="grow">${label}</span>
      <button type="button" class="chip-btn" data-name>${scan.product ? 'Change' : 'Name this drug'}</button><button type="button" class="chip-btn" data-clear aria-label="Clear the scanned drug">Clear</button>`;
    paintIcons(chip);
    chip.querySelector('[data-name]').addEventListener('click', () => { busy = true; ctx.navigate('product', { scan }, { replace: true }); });
    chip.querySelector('[data-clear]').addEventListener('click', () => { scan = null; showScan(); });
  };
  showScan();

  async function onBarcode(code) {
    if (scan && scan.upc === code) return;
    const mine = scan = { upc: code, candidates: ndcCandidatesFromUpc(code), product: null, looking: true };
    if (navigator.vibrate) navigator.vibrate(30);
    showScan();
    const product = await resolveScan(mine, ctx.store);
    if (scan !== mine || gone) return;
    scan = { upc: mine.upc, candidates: mine.candidates, product };
    showScan();
  }

  // a photo of just a barcode is a scan; a photo with a tray in it is counted (and filed under any bottle in frame)
  const go = async blob => {
    if (busy) return;
    busy = true;
    let photo = null;
    try { photo = await decodePhoto(blob); } catch { /* the result screen reports files that will not open */ }
    const code = photo ? decodeBarcode(photo.imageData, { fine: true }) : null;
    if (code && photoQuality(photo.imageData).tray === false) {
      busy = false; input.value = '';
      if (scan && scan.upc === code) ctx.toast('That bottle is already scanned. Now take the tray photo.');
      else onBarcode(code);
      return;
    }
    let use = scan;
    if (code && (!scan || scan.upc !== code)) { use = { upc: code, candidates: ndcCandidatesFromUpc(code), product: null }; use.product = await resolveScan(use, ctx.store); }
    ctx.navigate('result', { blob, photo, scan: use ? { upc: use.upc, candidates: use.candidates, product: use.product } : null }, { replace: true });
  };

  const live = () => !!stream && stream.getVideoTracks().some(t => t.readyState === 'live');
  // iPhone: the preview must be muted and inline, and a start without a tap can be refused, leaving a black box
  video.muted = true; video.setAttribute('playsinline', ''); video.setAttribute('webkit-playsinline', '');
  const play = async () => {
    try { await video.play(); } catch { /* refused until the user taps */ }
    const ok = !video.paused;
    tap.hidden = ok || !stream;
    return ok;
  };
  tap.addEventListener('click', () => play());
  video.addEventListener('playing', () => { tap.hidden = true; });
  const ask = async () => {
    const tries = [
      { audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } } },
      { audio: false, video: { facingMode: facing } },
      { audio: false, video: true },
    ];
    let err;
    for (const c of tries) { try { return await navigator.mediaDevices.getUserMedia(c); } catch (e) { err = e; if (e && e.name === 'NotAllowedError') break; } }
    throw err;
  };
  async function start() {
    stop();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera api');
      const s = await ask();
      if (gone) { for (const t of s.getTracks()) t.stop(); return; }
      stream = s;
      for (const t of s.getVideoTracks()) t.addEventListener('ended', () => { clearLive(); if (!gone && !document.hidden && stream === s) start(); });
      video.srcObject = stream; msg.hidden = true;
      if (video.readyState < 1) await new Promise(r => { video.addEventListener('loadedmetadata', r, { once: true }); setTimeout(r, 1500); });
      await play();
    } catch (e) {
      tap.hidden = true; clearLive();
      msg.hidden = false;
      msg.textContent = e && e.name === 'NotAllowedError'
        ? 'Camera access is off for this app. Allow the camera in Settings (Safari → Camera), or tap the shutter to take a photo.'
        : 'Camera not available here. Tap the shutter to take or choose a photo.';
    }
  }
  function stop() { if (stream) for (const t of stream.getTracks()) t.stop(); stream = null; tap.hidden = true; clearLive(); }
  // iOS stops the camera when the app is backgrounded or the phone locks; bring it back when we are visible again
  const onVisible = () => { if (document.hidden) clearLive(); else if (!gone && !live()) start(); };
  document.addEventListener('visibilitychange', onVisible);

  // Some iPhones (home-screen apps especially) decode the camera but leave the <video> box black.
  // Painting each frame onto a canvas shows the picture either way.
  let raf = 0;
  const paint = () => {
    raf = requestAnimationFrame(paint);
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!stream || !vw) { if (live2d.width) live2d.getContext('2d').clearRect(0, 0, live2d.width, live2d.height); return; }
    const r = live2d.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(r.width * dpr), ch = Math.round(r.height * dpr);
    if (!cw || !ch) return;
    if (live2d.width !== cw || live2d.height !== ch) { live2d.width = cw; live2d.height = ch; }
    const s = Math.max(cw / vw, ch / vh), dw = vw * s, dh = vh * s;      // cover, like object-fit
    const g = live2d.getContext('2d'), ox = (cw - dw) / 2, oy = (ch - dh) / 2;
    g.drawImage(video, ox, oy, dw, dh);
    if (liveOn && liveDots) {
      // dots are fractions of the visible part of the frame, which fills the canvas
      const rad = Math.max(3, dotDiameter(r.width, ctx.settings.dotSize) * dpr / 2), fill = DOT_COLORS[ctx.settings.dotColor] || DOT_COLORS.teal;
      g.lineWidth = Math.max(1.5, rad * 0.25);
      for (const d of liveDots) {
        const x = d.x * cw, y = d.y * ch;
        g.beginPath(); g.arc(x, y, rad, 0, 2 * Math.PI);
        g.fillStyle = fill; g.fill();
        g.strokeStyle = d.doubtful ? '#EF9F27' : 'rgba(255,255,255,0.9)'; g.stroke();
      }
    }
  };
  raf = requestAnimationFrame(paint);

  // grab only the part of the frame the preview shows, so what you see is what gets counted
  const canvases = {};
  const grab = (maxSide, key) => {
    const vw = video.videoWidth, vh = video.videoHeight, box = live2d.getBoundingClientRect();
    if (!live() || !vw) return null;
    const { sx, sy, sw, sh } = box.width && box.height ? coverRect(vw, vh, box.width, box.height) : { sx: 0, sy: 0, sw: vw, sh: vh };
    const s = Math.min(1, maxSide / Math.max(sw, sh)), w = Math.round(sw * s), hgt = Math.round(sh * s);
    const c = key ? (canvases[key] = canvases[key] || document.createElement('canvas')) : document.createElement('canvas');
    if (c.width !== w || c.height !== hgt) { c.width = w; c.height = hgt; }
    c.getContext('2d', { willReadFrequently: true }).drawImage(video, sx, sy, sw, sh, 0, 0, w, hgt);
    return c;
  };

  view.querySelector('.shutter').addEventListener('click', async () => {
    const c = grab(4096);
    if (!c) return input.click();
    go(await canvasToBlob(c, 'image/jpeg', 0.92));
  });
  view.querySelector('[aria-label="Choose a photo"]').addEventListener('click', () => input.click());
  input.addEventListener('change', () => { if (input.files[0]) go(input.files[0]); });
  view.querySelector('[aria-label="Help"]').addEventListener('click', () => { const s = view.querySelector('[data-help]'); s.hidden = !s.hidden; });
  view.querySelector('[aria-label="Switch camera"]').addEventListener('click', () => { facing = facing === 'environment' ? 'user' : 'environment'; start(); });

  // look for a bottle barcode a few times a second
  timer = setInterval(() => {
    const c = grab(900, 'barcode');
    if (!c || busy) return;
    const code = decodeBarcode(c.getContext('2d').getImageData(0, 0, c.width, c.height));
    if (code) onBarcode(code);
  }, 450);

  const showMode = () => {
    badge.hidden = !liveOn;
    prompt.textContent = liveOn ? 'When every pill has a dot, take the photo' : 'Scan the bottle or count the pills';
    if (!liveOn) clearLive();
  };
  let lastLive = 0;
  const setBadge = (n, doubt = '') => {
    badge.querySelector('[data-n]').textContent = n;
    badge.querySelector('[data-doubt]').textContent = doubt;
    badge.dataset.dots = String(liveDots ? liveDots.length : 0);
  };
  function clearLive() { liveDots = null; if (badge) setBadge('–'); }
  const liveTick = async () => {
    if (!liveOn || gone || busy || liveBusy || document.hidden) return;
    if (Date.now() - lastLive < LIVE_GAP_MS) return;          // a short rest between counts saves battery and heat
    const c = grab(LIVE_SIDE * 1.5, 'live');
    if (!c) { clearLive(); return; }
    liveBusy = true;
    try {
      liveCounter = liveCounter || createLiveCounter();
      const img = c.getContext('2d').getImageData(0, 0, c.width, c.height), W = c.width, H = c.height;
      const r = await liveCounter.count(img, { workSide: LIVE_SIDE, trayOnly: ctx.settings.trayOnly });
      if (gone || !liveOn || !r) return;                      // left, switched to Photo, or superseded
      if (r.error) { clearLive(); return; }                   // the preview keeps working without a count
      if (r.reason) { liveDots = []; setBadge('–', r.reason === 'no-pills' ? 'no pills found' : ''); return; }
      liveDots = r.pills.map(pt => ({ x: pt.x / W, y: pt.y / H, doubtful: pt.doubtful }));
      const doubt = liveDots.filter(d => d.doubtful).length;
      const notes = [(r.uncertain || []).includes('no-tray') ? 'no tray found' : '', doubt ? `${doubt} to check` : ''].filter(Boolean).join(' · ');
      setBadge(String(r.count), notes);
    } catch {
      clearLive();
    } finally { liveBusy = false; lastLive = Date.now(); }
  };
  liveTimer = setInterval(liveTick, 150);
  view.querySelectorAll('input[name="mode"]').forEach(r => r.addEventListener('change', () => {
    liveOn = r.value === 'live' && r.checked;
    if (!liveOn) clearLive();
    showMode();
    Promise.resolve(ctx.saveSettings({ countMode: liveOn ? 'live' : 'photo' })).catch(() => ctx.toast('Could not remember the mode.', { error: true }));
  }));
  showMode();

  start();
  return () => { gone = true; clearInterval(liveTimer); if (liveCounter) liveCounter.close(); cancelAnimationFrame(raf); clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); stop(); };
}
