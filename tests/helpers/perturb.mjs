// Exposure, colour-cast and rotation variants of a photo, to check the engine is not tuned to one exposure.
const clone = img => ({ data: new Uint8ClampedArray(img.data), width: img.width, height: img.height });
export function gain(img, r, g = r, b = r) {
  const o = clone(img), d = o.data;
  for (let i = 0; i < d.length; i += 4) { d[i] = d[i] * r; d[i + 1] = d[i + 1] * g; d[i + 2] = d[i + 2] * b; }
  return o;
}
export function rotate180(img) {
  const o = clone(img), d = o.data, n = img.width * img.height;
  for (let i = 0; i < n; i++) { const j = n - 1 - i; d[4 * i] = img.data[4 * j]; d[4 * i + 1] = img.data[4 * j + 1]; d[4 * i + 2] = img.data[4 * j + 2]; d[4 * i + 3] = 255; }
  return o;
}
export const VARIANTS = {
  'darker 15%': i => gain(i, 0.85), 'brighter 8%': i => gain(i, 1.08), 'brighter 15%': i => gain(i, 1.15),
  'warm cast 7%': i => gain(i, 1.07, 1, 0.93), 'cool cast 7%': i => gain(i, 0.93, 1, 1.07), 'rotated 180': rotate180,
};
