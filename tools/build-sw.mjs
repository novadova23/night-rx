// Writes the precache file list and a content hash into sw.js. Usage: node tools/build-sw.mjs [--check]
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const root = new URL('../', import.meta.url).pathname;
const walk = dir => readdirSync(join(root, dir)).flatMap(f => (statSync(join(root, dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
export function appFiles() { return ['index.html', 'styles.css', 'manifest.webmanifest', ...walk('src'), ...walk('icons')].sort(); }

export function expected(sw) {
  const files = appFiles(), hash = createHash('sha256');
  for (const f of files) hash.update(f).update(readFileSync(join(root, f)));
  return sw.replace(/const VERSION = '[^']*';/, `const VERSION = '${hash.digest('hex').slice(0, 12)}';`)
    .replace(/const FILES = \[[^\]]*\];/, `const FILES = [\n${['./', ...files.map(f => './' + f)].map(f => `  '${f}',`).join('\n')}\n];`);
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const path = join(root, 'sw.js'), sw = readFileSync(path, 'utf8'), next = expected(sw);
  if (process.argv.includes('--check')) { if (sw !== next) { console.error('sw.js is out of date: run node tools/build-sw.mjs'); process.exit(1); } }
  else { writeFileSync(path, next); console.log('sw.js updated'); }
}
