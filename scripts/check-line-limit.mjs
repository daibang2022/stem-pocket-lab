// Guard for the architecture rule "every source file stays under 250 lines".
// Scans hand-written files only (generated/lock/data files are skipped).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const LIMIT = 250;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCAN = ['src', 'scripts', 'tests', 'public', 'index.html', 'vite.config.ts', 'tsconfig.json', 'package.json'];
const SKIP_DIRS = new Set(['models', 'ort']); // public/models = model data, public/ort = generated
const SKIP_FILES = new Set(['package-lock.json']);
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.css', '.html', '.json', '.svg', '.webmanifest', '.md']);

function* walk(relative) {
  const absolute = join(root, relative);
  if (statSync(absolute).isDirectory()) {
    for (const entry of readdirSync(absolute).sort()) {
      if (SKIP_DIRS.has(entry)) continue;
      yield* walk(join(relative, entry));
    }
    return;
  }
  yield relative;
}

const offenders = [];
for (const start of SCAN) {
  for (const relative of walk(start)) {
    if (SKIP_FILES.has(relative) || !EXTENSIONS.has(extname(relative))) continue;
    const lines = readFileSync(join(root, relative), 'utf8').split('\n').length;
    if (lines >= LIMIT) offenders.push(`${relative} (${lines} dòng)`);
  }
}

if (offenders.length > 0) {
  console.error(`[check-lines] Có file đạt/ng vượt ${LIMIT} dòng:\n  - ${offenders.join('\n  - ')}`);
  process.exit(1);
}
console.log(`[check-lines] OK — mọi file source đều dưới ${LIMIT} dòng.`);
