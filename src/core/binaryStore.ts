import type { ModelSpec } from './lensTypes';
import { modelUrl } from './paths';

/**
 * Offline storage for the big binaries the app needs — the ONNX models and the
 * ONNX runtime WASM — kept in the Cache API, separate from the service worker.
 * One toggle controls it ("Lưu model & runtime để dùng offline"); off = always
 * download from the network.
 */
const MODELS_CACHE = 'spl-models-v1';
const RUNTIME_CACHE = 'spl-runtime-v1';
const PREF_KEY = 'spl.prefs.modelCache';

export type FetchProgress = (loaded: number, total: number, fromCache: boolean) => void;

export interface FetchedBinary {
  buffer: ArrayBuffer;
  fromCache: boolean;
}

export function isOfflineStoreEnabled(): boolean {
  try {
    return localStorage.getItem(PREF_KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Turning the store off also wipes whatever it already holds. */
export async function setOfflineStoreEnabled(enabled: boolean): Promise<void> {
  try {
    localStorage.setItem(PREF_KEY, enabled ? 'on' : 'off');
  } catch {
    // storage unavailable (private mode) — the toggle still applies for this session only
  }
  if (!enabled) await clearOfflineStore();
}

export async function clearOfflineStore(): Promise<void> {
  await Promise.all([deleteCache(MODELS_CACHE), deleteCache(RUNTIME_CACHE)]);
}

/** Downloads a model (or reads it from the cache) while reporting byte progress. */
export async function fetchModel(spec: ModelSpec, onProgress?: FetchProgress): Promise<FetchedBinary> {
  return fetchBinary(modelUrl(spec.file), storeFor(MODELS_CACHE), spec.bytes, `model "${spec.id}"`, onProgress);
}

/** Same, for a runtime binary given by its full URL. */
export async function fetchRuntimeBinary(url: string, fallbackBytes: number, onProgress?: FetchProgress): Promise<FetchedBinary> {
  return fetchBinary(url, storeFor(RUNTIME_CACHE), fallbackBytes, 'runtime ONNX (WASM)', onProgress);
}

function storeFor(cacheName: string): string | null {
  return isOfflineStoreEnabled() ? cacheName : null;
}

async function deleteCache(cacheName: string): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    await caches.delete(cacheName);
  } catch {
    // ignore — nothing cached or storage blocked
  }
}

async function fetchBinary(url: string, cacheName: string | null, fallbackBytes: number, label: string, onProgress?: FetchProgress): Promise<FetchedBinary> {
  const cache = await openCache(cacheName);
  if (cache) {
    const hit = await cache.match(url).catch(() => undefined);
    if (hit) {
      const buffer = await hit.arrayBuffer();
      onProgress?.(buffer.byteLength, buffer.byteLength, true);
      return { buffer, fromCache: true };
    }
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Không tải được ${label} (HTTP ${response.status}).`);
  const total = Number(response.headers.get('Content-Length')) || fallbackBytes;
  const buffer = await readWithProgress(response, total, onProgress);
  if (cache) await cache.put(url, new Response(buffer, { headers: { 'Content-Length': String(buffer.byteLength) } })).catch(() => undefined);
  return { buffer, fromCache: false };
}

async function openCache(cacheName: string | null): Promise<Cache | null> {
  if (!cacheName || typeof caches === 'undefined') return null;
  try {
    return await caches.open(cacheName);
  } catch {
    return null;
  }
}

async function readWithProgress(response: Response, total: number, onProgress?: FetchProgress): Promise<ArrayBuffer> {
  if (!response.body) return response.arrayBuffer();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  let lastReport = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    const now = performance.now();
    if (now - lastReport > 80) {
      onProgress?.(loaded, Math.max(total, loaded), false);
      lastReport = now;
    }
  }
  onProgress?.(loaded, loaded, false);
  const out = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out.buffer;
}
