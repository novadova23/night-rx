// Prints count, recall, precision, doubtful dots and time for every fixture. Usage: node tools/report.mjs
import { readFileSync } from 'node:fs';
import { loadImage, fixturePath } from '../tests/helpers/load-image.mjs';
import { matchPoints, medianNearestNeighbor } from '../tests/helpers/match.mjs';
import { countPills } from '../src/count/engine.js';

const truth = JSON.parse(readFileSync(fixturePath('truth.json'), 'utf8'));
for (const t of truth) {
  const img = await loadImage(fixturePath(t.file));
  const t0 = performance.now(), r = countPills(img), ms = performance.now() - t0;
  const m = matchPoints(r.pills.map(p => [p.x, p.y]), t.dots, 0.5 * medianNearestNeighbor(t.dots));
  console.log(`${t.name.padEnd(18)} ${String(r.count).padStart(3)}/${t.expected}  recall ${m.recall.toFixed(3)}  precision ${m.precision.toFixed(3)}  doubtful ${r.pills.filter(p => p.doubtful).length}  ${ms.toFixed(0)} ms`);
}
