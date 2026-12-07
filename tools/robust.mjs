// Count every fixture under exposure / colour-cast / rotation changes. Usage: node tools/robust.mjs [fixture-substring]
import { readFileSync } from 'node:fs';
import { loadImage, fixturePath } from '../tests/helpers/load-image.mjs';
import { VARIANTS } from '../tests/helpers/perturb.mjs';
import { countPills } from '../src/count/engine.js';
import { photoQuality } from '../src/count/quality.js';
const truth = JSON.parse(readFileSync(fixturePath('truth.json'), 'utf8')).filter(t => !process.argv[2] || t.name.includes(process.argv[2]));
let bad = 0, silent = 0;
for (const t of truth) {
  const img = await loadImage(fixturePath(t.file)), cells = [];
  for (const [name, fn] of Object.entries(VARIANTS)) {
    const v = fn(img), q = photoQuality(v), r = q.ok ? countPills(v) : null;
    const off = r ? r.count - t.expected : null, ok = r && Math.abs(off) <= 2, warned = !r || r.uncertain.length > 0;
    if (!ok) bad++; if (!ok && !warned) silent++;
    cells.push(r ? `${off >= 0 ? '+' : ''}${off}${r.uncertain.length ? '?' : ''}` : q.reason);
  }
  console.log(t.name.padEnd(17), cells.map(c => c.padStart(7)).join(''));
}
console.log(`columns: ${Object.keys(VARIANTS).join(' | ')}\nbeyond +-2: ${bad}, of which with no warning: ${silent}`);
