import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const sharp = require('/opt/npm-tools/node_modules/sharp');

export async function loadImage(path) {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height };
}

export function fixturePath(file) {
  return new URL(`../fixtures/${file}`, import.meta.url).pathname;
}
