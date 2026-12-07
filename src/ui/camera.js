// Camera: live viewfinder with a shutter, a photo picker as fallback, and bottle barcode pick-up.
import { h, esc } from './dom.js';
import { paintIcons } from './icons.js';
import { decodeBarcode, ndcCandidatesFromUpc } from '../scan/barcode.js';
import { resolveScan } from '../data/lookup.js';
import { photoQuality } from '../count/quality.js';
import { canvasToBlob, decodePhoto } from './photo.js';

export async function render(root, params, ctx) {
  const view = h(`<div data-screen="camera" class="cam">
    <div class="cam-top"><span style="width:48px"></span><p class="cam-prompt">Scan the bottle or count the pills</p>
      <button type="button" class="round" aria-label="Switch camera"><span class="ico" data-ico="rotate"></span></button></div>
    <div class="cam-view"><video playsinline muted autoplay></video><div class="cam-msg" hidden></div><div class="scan-chip" hidden></div></div>
    <div class="sheet" data-help hidden><strong>For a good count</strong><ul><li>Spread the pills in one layer on the blue tray.</li><li>Hold the phone flat above the tray so the whole tray shows.</li><li>Tilt away from bright glare if you can.</li><li>To log a count under a drug, point at the bottle's barcode first.</li></ul></div>
    <div class="cam-controls">
      <button type="button" class="round" aria-label="Choose a photo"><span class="ico" data-ico="camera"></span></button>
      <button type="button" class="shutter" aria-label="Take photo"></button>
      <button type="button" class="round" aria-label="Help"><span class="ico" data-ico="help"></span></button>
    </div>
    <input type="file" accept="image/*" data-photo-input hidden>
  </div>`);
  root.append(view);
  const video = view.querySelector('video'), msg = view.querySelector('.cam-msg'), chip = view.querySelector('.scan-chip'), input = view.querySelector('[data-photo-input]');
  let stream = null, facing = 'environment', scan = params.scan || null, timer = null, gone = false, busy = false;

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
    if (code && photoQuality(photo.imageData).reason === 'no-tray') {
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
  async function start() {
    stop();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera api');
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1920 } } });
      if (gone) { for (const t of s.getTracks()) t.stop(); return; }
      stream = s;
      for (const t of s.getVideoTracks()) t.addEventListener('ended', () => { if (!gone && !document.hidden && stream === s) start(); });
      video.srcObject = stream; msg.hidden = true;
      await video.play().catch(() => {});
    } catch {
      msg.hidden = false; msg.textContent = 'Camera not available here. Tap the shutter to take or choose a photo.';
    }
  }
  function stop() { if (stream) for (const t of stream.getTracks()) t.stop(); stream = null; }
  // iOS stops the camera when the app is backgrounded or the phone locks; bring it back when we are visible again
  const onVisible = () => { if (!gone && !document.hidden && !live()) start(); };
  document.addEventListener('visibilitychange', onVisible);

  const grab = maxSide => {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!live() || !vw) return null;
    const s = Math.min(1, maxSide / Math.max(vw, vh)), c = document.createElement('canvas');
    c.width = Math.round(vw * s); c.height = Math.round(vh * s);
    c.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0, c.width, c.height);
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
    const c = grab(900);
    if (!c || busy) return;
    const code = decodeBarcode(c.getContext('2d').getImageData(0, 0, c.width, c.height));
    if (code) onBarcode(code);
  }, 450);

  start();
  return () => { gone = true; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); stop(); };
}
