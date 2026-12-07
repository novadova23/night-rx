// Camera: live viewfinder with a shutter, a photo picker as fallback, and bottle barcode pick-up.
import { h, esc } from './dom.js';
import { paintIcons } from './icons.js';
import { decodeBarcode, ndcCandidatesFromUpc } from '../scan/barcode.js';
import { findByNdc } from '../data/catalog.js';
import { canvasToBlob } from './photo.js';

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
    chip.innerHTML = `<span class="ico" data-ico="barcode"></span><span>${scan.product ? `${esc(scan.product.name)} ${esc(scan.product.strength)}` : `Barcode read: NDC ${esc(scan.candidates[0] || scan.upc)}. Not on your list yet.`}</span>`;
    paintIcons(chip);
  };
  showScan();

  const go = blob => { if (!busy) { busy = true; ctx.navigate('result', { blob, scan }, { replace: true }); } };

  async function start() {
    stop();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera api');
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1920 } } });
      if (gone) return stop();
      video.srcObject = stream; msg.hidden = true;
      await video.play().catch(() => {});
    } catch {
      msg.hidden = false; msg.textContent = 'Camera not available here. Tap the shutter to take or choose a photo.';
    }
  }
  function stop() { if (stream) for (const t of stream.getTracks()) t.stop(); stream = null; }

  const grab = maxSide => {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!stream || !vw) return null;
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
  const catalog = await ctx.store.getCatalog();
  timer = setInterval(() => {
    const c = grab(900);
    if (!c || busy) return;
    const code = decodeBarcode(c.getContext('2d').getImageData(0, 0, c.width, c.height));
    if (!code || (scan && scan.upc === code)) return;
    const candidates = ndcCandidatesFromUpc(code);
    scan = { upc: code, candidates, product: findByNdc(catalog, candidates) };
    if (navigator.vibrate) navigator.vibrate(30);
    showScan();
  }, 450);

  start();
  return () => { gone = true; clearInterval(timer); stop(); };
}
