// Render a UPC-A / EAN-13 barcode into an RGBA image for decoder tests.
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = L.map(p => [...p].reverse().map(c => (c === '0' ? '1' : '0')).join(''));
const R = L.map(p => [...p].map(c => (c === '0' ? '1' : '0')).join(''));
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

export function modules(code) {
  const d = (code.length === 12 ? '0' + code : code).split('').map(Number);
  let m = '101';
  for (let i = 1; i <= 6; i++) m += (PARITY[d[0]][i - 1] === 'L' ? L : G)[d[i]];
  m += '01010';
  for (let i = 7; i <= 12; i++) m += R[d[i]];
  return m + '101';
}

/** @returns {{data, width, height}} bars drawn with `module` px per module, rotated by `deg`, with seeded noise */
export function renderBarcode(code, { module = 2, deg = 0, noise = 12, width = 420, height = 260, vertical = false } = {}) {
  const m = modules(code), data = new Uint8ClampedArray(width * height * 4);
  const cs = Math.cos(deg * Math.PI / 180), sn = Math.sin(deg * Math.PI / 180), bw = m.length * module, bh = 90;
  let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff - 0.5) * 2 * noise;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let dx = x - width / 2, dy = y - height / 2;
    if (vertical) [dx, dy] = [dy, -dx];
    const u = dx * cs + dy * sn + bw / 2, v = -dx * sn + dy * cs + bh / 2;
    const bar = u >= 0 && u < bw && v >= 0 && v < bh && m[Math.floor(u / module)] === '1';
    const val = (bar ? 30 : 235) + rnd(), i = (y * width + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = val; data[i + 3] = 255;
  }
  return { data, width, height };
}
