import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const sharp = require('/opt/npm-tools/node_modules/sharp');

async function run(pipeline) {
  const { data, info } = await pipeline.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height };
}
export const darken = (path, factor) => run(sharp(path).linear(factor, 0));
export const blur = (path, sigma) => run(sharp(path).blur(sigma));
export const resizeTo = (path, w, h) => run(sharp(path).resize(w, h, { fit: 'fill' }));
export function solid(w, h, [r, g, b]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255; }
  return { data, width: w, height: h };
}
/** Paint a disc of the tray's own colour over every listed point (an empty tray made from a full one). */
export function paintOut(img, points, radius) {
  const { data, width: w, height: h } = img, rs = [], gs = [], bs = [];
  for (let i = 0; i < data.length; i += 4 * 37) if (data[i + 2] > data[i] + 40 && data[i + 2] > data[i + 1] + 40 && data[i + 2] < 160) { rs.push(data[i]); gs.push(data[i + 1]); bs.push(data[i + 2]); }
  const med = a => a.sort((x, y) => x - y)[a.length >> 1], c = [med(rs), med(gs), med(bs)];
  for (const [px, py] of points) for (let y = Math.max(0, Math.floor(py - radius)); y <= Math.min(h - 1, py + radius); y++) for (let x = Math.max(0, Math.floor(px - radius)); x <= Math.min(w - 1, px + radius); x++)
    if ((x - px) ** 2 + (y - py) ** 2 <= radius * radius) { const i = (y * w + x) * 4; data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; }
  return img;
}
