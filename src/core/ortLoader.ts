import { fetchRuntimeBinary, type FetchProgress } from './binaryStore';
import { assetUrl } from './paths';

export type Backend = 'wasm' | 'webgpu';
export type OrtModule = typeof import('onnxruntime-web/wasm');

/** Emscripten binary behind each entry point (ORT still imports the small .mjs glue from `wasmPaths`). */
const WASM_BINARY: Record<Backend, { file: string; bytes: number }> = {
  wasm: { file: 'ort-wasm-simd-threaded.wasm', bytes: 14848852 },
  webgpu: { file: 'ort-wasm-simd-threaded.asyncify.wasm', bytes: 28747738 },
};

let loaded: { backend: Backend; mod: OrtModule; alsoWasm: boolean } | null = null;
const inflight = new Map<Backend, Promise<OrtModule>>();

/** A WebGPU module also carries the WASM backend, so it can serve `wasm` after a fallback. */
const serves = (entry: { backend: Backend; alsoWasm: boolean }, backend: Backend): boolean =>
  entry.backend === backend || (backend === 'wasm' && entry.alsoWasm);

/**
 * Lazy-loads onnxruntime-web on first use (never during first paint), pinned to
 * our own `public/ort/` folder so no request ever goes to a CDN. The WASM
 * binary is fetched by the app — cached, with byte progress, like the models —
 * and handed to ORT as `wasmBinary`; the service worker leaves that path alone.
 */
export function getOrt(backend: Backend, onProgress?: FetchProgress): Promise<OrtModule> {
  if (loaded && serves(loaded, backend)) return Promise.resolve(loaded.mod);
  let task = inflight.get(backend);
  if (!task) {
    task = loadOrt(backend, onProgress).finally(() => inflight.delete(backend));
    inflight.set(backend, task);
  }
  return task;
}

async function loadOrt(backend: Backend, onProgress?: FetchProgress): Promise<OrtModule> {
  const mod = backend === 'webgpu' ? await import('onnxruntime-web/webgpu') : await import('onnxruntime-web/wasm');
  const base = new URL(assetUrl('ort/'), document.baseURI);
  // ORT joins paths as `${wasmPaths}${file}` (no separator) and needs an absolute URL for its origin checks.
  mod.env.wasm.wasmPaths = base.href;
  const binary = WASM_BINARY[backend];
  mod.env.wasm.wasmBinary = (await fetchRuntimeBinary(new URL(binary.file, base).href, binary.bytes, onProgress)).buffer;
  loaded = { backend, mod, alsoWasm: false };
  return mod;
}

/** True once the runtime for this backend is imported and its WASM binary is in memory. */
export function isRuntimeLoaded(backend: Backend): boolean {
  return loaded !== null && serves(loaded, backend);
}

/** Records that the loaded WebGPU module is now also serving the WASM backend. */
export function markWasmFallback(): void {
  if (loaded) loaded.alsoWasm = true;
}

export function supportsWebGpu(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator && Boolean(navigator.gpu);
}
