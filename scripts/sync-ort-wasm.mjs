// Copies the onnxruntime-web WASM runtime files into public/ort/.
//
// The app sets `ort.env.wasm.wasmPaths = BASE_URL + 'ort/'` so the exact same
// relative paths work on the Vite dev server AND in the production build
// (public/* is copied verbatim into dist/*). Running this on postinstall and
// before dev/build keeps public/ort in sync with the installed ORT version.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const packageRoot = resolve(dirname(fileURLToPath(import.meta.resolve('onnxruntime-web/wasm'))), '..');
const ORT_DIST = join(packageRoot, 'dist');
const OUT_DIR = join(projectRoot, 'public', 'ort');

// `onnxruntime-web/wasm`    -> ort-wasm-simd-threaded.{mjs,wasm}
// `onnxruntime-web/webgpu`  -> ort-wasm-simd-threaded.asyncify.{mjs,wasm}
// The jsep/jspi flavours are not referenced by either entry point, so they are skipped.
const isRuntimeFile = (name) => /^ort-wasm-simd-threaded(\.asyncify)?\.(mjs|wasm)$/.test(name);

function main() {
  if (!existsSync(ORT_DIST)) {
    console.error(`[sync-ort-wasm] onnxruntime-web not found at ${ORT_DIST}. Run "npm install" first.`);
    process.exit(1);
  }
  const files = readdirSync(ORT_DIST).filter(isRuntimeFile);
  if (files.length === 0) {
    console.error('[sync-ort-wasm] no ort-wasm*.mjs/.wasm files found — unexpected onnxruntime-web layout.');
    process.exit(1);
  }
  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });
  for (const file of files) {
    copyFileSync(join(ORT_DIST, file), join(OUT_DIR, file));
  }
  const { version } = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'));
  writeFileSync(join(OUT_DIR, 'VERSION.txt'), `${version}\n`, 'utf8');
  console.log(`[sync-ort-wasm] onnxruntime-web ${version}: copied ${files.length} runtime files -> public/ort`);
}

main();
