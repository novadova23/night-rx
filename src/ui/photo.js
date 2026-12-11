// Image plumbing shared by the camera, result and log screens.

/** Decode a photo Blob to pixels, long side capped at maxSide. Returns {imageData, canvas}. */
export async function decodePhoto(blob, maxSide = 2000) {
  let bmp;
  try { bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch { bmp = await createImageBitmap(blob); }
  const s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * s); canvas.height = Math.round(bmp.height * s);
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  if (bmp.close) bmp.close();
  return { canvas, imageData: g.getImageData(0, 0, canvas.width, canvas.height) };
}

export function canvasToBlob(canvas, type = 'image/jpeg', quality = 0.85) {
  return new Promise((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('Could not encode the photo.'))), type, quality));
}

/** Scaled copy of a canvas (long side = side). square = centre crop to a square. */
export function scaled(src, side, square = false) {
  const c = document.createElement('canvas');
  if (square) {
    const m = Math.min(src.width, src.height);
    c.width = c.height = side;
    c.getContext('2d').drawImage(src, (src.width - m) / 2, (src.height - m) / 2, m, m, 0, 0, side, side);
  } else {
    const s = Math.min(1, side / Math.max(src.width, src.height));
    c.width = Math.round(src.width * s); c.height = Math.round(src.height * s);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  }
  return c;
}

export const DOT_COLORS = { teal: '#1D9E75', orange: '#F0703C', yellow: '#FFD23F' };

/** Dot diameter in CSS px for a stage of the given width. size is the 0-1 setting. */
export const dotDiameter = (stageWidth, size) => Math.round(stageWidth * (0.018 + 0.04 * size));

/** The part of a vw×vh camera frame that an object-fit: cover box of cw×ch shows. */
export function coverRect(vw, vh, cw, ch) {
  const s = Math.max(cw / vw, ch / vh), sw = Math.min(vw, Math.round(cw / s)), sh = Math.min(vh, Math.round(ch / s));
  return { sx: Math.round((vw - sw) / 2), sy: Math.round((vh - sh) / 2), sw, sh };
}
