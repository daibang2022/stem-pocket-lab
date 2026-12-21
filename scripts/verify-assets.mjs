// Read-only check of the files the app serves from `public/`.
// Run: node scripts/verify-assets.mjs  (or: npm run check:assets)
//
// Exits 1 only when a required asset is missing or has the wrong size.
// `_downloads/` is optional and only reported, never a failure.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');

/** The 7 ONNX files, with the byte sizes the app declares (resistorConfig/vernier/meter/docrectify). */
const MODELS = [
  ['resistorlens_v2/resistor_kpts.onnx', 12_538_281],
  ['resistorlens_v2/band_reader.onnx', 6_343_594],
  ['vernierlens_v2/vernierlens_v1.onnx', 4_657_298],
  ['meterlens_v2/gauge_keypoints.onnx', 12_688_474],
  ['meterlens_v2/meniscus_net.onnx', 4_304_658],
  ['docrectify_v2/doc_dewarp.onnx', 4_837_931],
  ['docrectify_v2/doc_clean.onnx', 2_486_502],
];

/** Optional: present after `npm install` (postinstall runs scripts/sync-ort-wasm.mjs). */
const ORT_FILES = [
  ['ort/ort-wasm-simd-threaded.wasm', 14_848_852],
  ['ort/ort-wasm-simd-threaded.mjs', 24_738],
  ['ort/ort-wasm-simd-threaded.asyncify.wasm', 28_747_738],
  ['ort/ort-wasm-simd-threaded.asyncify.mjs', 53_457],
];

const ICONS = [
  ['icons/icon-192.png', 192],
  ['icons/icon-512.png', 512],
  ['icons/icon-maskable-512.png', 512],
  ['icons/apple-touch-icon.png', 180],
];

const SHELL = ['favicon.svg', 'manifest.webmanifest', 'sw.js', '404.html', 'robots.txt'];

/** Social preview image: exact 1200×630 PNG. */
const OG = ['og.png', 1200, 630];

const problems = [];
const ok = (label) => console.log(`  ok   ${label}`);
const warn = (label) => console.log(`  warn ${label}`);

function sizeOf(relative) {
  const full = join(pub, relative);
  return existsSync(full) ? statSync(full).size : null;
}

function checkModels() {
  console.log('models/');
  let total = 0;
  for (const [file, expected] of MODELS) {
    const size = sizeOf(`models/${file}`);
    if (size === null) {
      problems.push(`missing models/${file}`);
      continue;
    }
    total += size;
    if (size !== expected) {
      problems.push(`models/${file}: ${size} bytes, expected ${expected}`);
      continue;
    }
    ok(`${file} — ${(size / 1048576).toFixed(2)} MiB`);
  }
  const found = readdirSync(join(pub, 'models'), { recursive: true }).filter((f) => String(f).endsWith('.onnx'));
  if (found.length !== MODELS.length) problems.push(`models/: found ${found.length} .onnx files, expected ${MODELS.length}`);
  console.log(`  ${MODELS.length} model · ${(total / 1048576).toFixed(2)} MiB`);
}

function checkOrt() {
  console.log('ort/ (optional — created by npm install)');
  if (!existsSync(join(pub, 'ort'))) {
    warn('public/ort/ is absent — run "npm run sync:ort" before dev/build');
    return;
  }
  for (const [file, expected] of ORT_FILES) {
    const size = sizeOf(file);
    if (size === null) {
      problems.push(`missing ${file}`);
      continue;
    }
    if (size !== expected) {
      problems.push(`${file}: ${size} bytes, expected ${expected}`);
      continue;
    }
    ok(`${file} — ${(size / 1048576).toFixed(2)} MiB`);
  }
  const version = existsSync(join(pub, 'ort/VERSION.txt')) ? readFileSync(join(pub, 'ort/VERSION.txt'), 'utf8').trim() : '';
  if (version) console.log(`  onnxruntime-web ${version}`);
  else problems.push('missing ort/VERSION.txt');
}

function checkIcons() {
  console.log('icons/ + shell');
  for (const [file, side] of ICONS) {
    const full = join(pub, file);
    if (!existsSync(full)) {
      problems.push(`missing ${file}`);
      continue;
    }
    const buffer = readFileSync(full);
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    if (width !== side || height !== side) {
      problems.push(`${file}: ${width}×${height}, expected ${side}×${side}`);
      continue;
    }
    ok(`${file} — ${width}×${height}, ${buffer.length} bytes`);
  }
  for (const file of SHELL) {
    if (!existsSync(join(pub, file))) problems.push(`missing ${file}`);
    else ok(`${file} — ${statSync(join(pub, file)).size} bytes`);
  }
  const [ogFile, ogW, ogH] = OG;
  const ogPath = join(pub, ogFile);
  if (!existsSync(ogPath)) {
    problems.push(`missing ${ogFile}`);
  } else {
    const buffer = readFileSync(ogPath);
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    if (width !== ogW || height !== ogH) problems.push(`${ogFile}: ${width}×${height}, expected ${ogW}×${ogH}`);
    else ok(`${ogFile} — ${width}×${height}, ${buffer.length} bytes`);
  }
}

function checkOptional() {
  console.log('optional');
  const downloads = join(root, '_downloads');
  if (existsSync(downloads)) {
    const zips = readdirSync(downloads).filter((f) => f.endsWith('.zip'));
    warn(`_downloads/ has ${zips.length} zip — left alone`);
  } else {
    ok('_downloads/ absent — nothing to check');
  }
}

checkModels();
checkOrt();
checkIcons();
checkOptional();

console.log('');
if (problems.length > 0) {
  console.error(`FAILED — ${problems.length} problem(s):`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(`OK — ${MODELS.length} models, icons and shell verified.`);
