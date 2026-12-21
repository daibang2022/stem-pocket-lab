import type { InferenceSession } from 'onnxruntime-web';
import type { ModelSpec } from './lensTypes';
import type { Backend, OrtModule } from './ortLoader';
import { getOrt, isRuntimeLoaded, markWasmFallback, supportsWebGpu } from './ortLoader';
import { clearOfflineStore, fetchModel, isOfflineStoreEnabled, setOfflineStoreEnabled } from './binaryStore';
import { readJson, writeJson } from './prefs';

export type LoadPhase = 'runtime' | 'cache' | 'download' | 'init';

export interface LoadProgress {
  model: ModelSpec;
  phase: LoadPhase;
  loaded: number;
  total: number;
  /** Whether the bytes belong to the ONNX runtime or to the model itself. */
  target: 'runtime' | 'model';
}

export interface RuntimeSnapshot {
  backend: Backend;
  webgpuAvailable: boolean;
  /** Sessions that are ready to run. */
  models: ModelSpec[];
  totalBytes: number;
  /** In-flight downloads / initialisation, keyed by model id. */
  progress: Record<string, LoadProgress>;
  /** Models + runtime are kept in the Cache API for offline use. */
  offlineStore: boolean;
}

/** An error that is already phrased for the user (never re-wrapped). */
export class AppError extends Error {}

const PREF_BACKEND = 'prefs.backend';
const sessions = new Map<string, InferenceSession>();
const inflight = new Map<string, Promise<InferenceSession>>();
const loadedSpecs = new Map<string, ModelSpec>();
const listeners = new Set<() => void>();
let generation = 0;
let snapshot: RuntimeSnapshot = {
  backend: supportsWebGpu() ? readJson<Backend>(PREF_BACKEND, 'wasm') : 'wasm',
  webgpuAvailable: supportsWebGpu(),
  models: [],
  totalBytes: 0,
  progress: {},
  offlineStore: isOfflineStoreEnabled(),
};

function emit(patch: Partial<RuntimeSnapshot>): void {
  snapshot = { ...snapshot, ...patch };
  listeners.forEach((listener) => listener());
}

export function subscribeRuntime(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getRuntimeSnapshot = (): RuntimeSnapshot => snapshot;

/** Live ORT sessions held in memory — used by the self-test to prove no session leaked. */
export const getSessionCount = (): number => sessions.size;

/**
 * Loads the ONNX runtime (JS glue + WASM binary) on first use, reporting the
 * binary's byte progress under `spec` so the UI can show what is being fetched.
 * Used by the lens runner before any session exists, and by `loadSession`.
 */
export function ensureRuntime(spec: ModelSpec): Promise<OrtModule> {
  const backend = snapshot.backend;
  if (isRuntimeLoaded(backend)) return getOrt(backend);
  return getOrt(backend, (loaded, total, fromCache) =>
    emit({ progress: { ...snapshot.progress, [spec.id]: { model: spec, target: 'runtime', phase: fromCache ? 'cache' : 'download', loaded, total } } }),
  );
}

/**
 * Lazy singleton per model: the first call downloads + initialises the session,
 * later calls reuse it. Only the models a lens actually asks for are loaded.
 */
export async function getSession(spec: ModelSpec): Promise<InferenceSession> {
  const ready = sessions.get(spec.id);
  if (ready) return ready;
  const pending = inflight.get(spec.id);
  if (pending) return pending;
  const task = loadSession(spec).finally(() => {
    if (inflight.get(spec.id) === task) inflight.delete(spec.id);
  });
  inflight.set(spec.id, task);
  return task;
}

async function loadSession(spec: ModelSpec): Promise<InferenceSession> {
  const report = (target: LoadProgress['target'], phase: LoadPhase, loaded = 0, total = spec.bytes) =>
    emit({ progress: { ...snapshot.progress, [spec.id]: { model: spec, target, phase, loaded, total } } });
  const fail = (what: string) => (error: unknown): never => {
    throw new AppError(`${what}: ${reasonOf(error)}`);
  };
  try {
    const { buffer } = await fetchModel(spec, (loaded, total, fromCache) => report('model', fromCache ? 'cache' : 'download', loaded, total)).catch(fail(`Không tải được model "${spec.id}"`));
    for (;;) {
      const myGeneration = generation;
      report('runtime', 'runtime');
      const ort = await ensureRuntime(spec).catch(fail('Không tải được runtime ONNX'));
      report('model', 'init', spec.bytes, spec.bytes);
      const { session, fellBack } = await createSession(ort, buffer, snapshot.backend);
      if (myGeneration === generation) {
        sessions.set(spec.id, session);
        loadedSpecs.set(spec.id, spec);
        if (fellBack) {
          markWasmFallback();
          writeJson(PREF_BACKEND, 'wasm');
        }
        emit(fellBack ? { ...summary(), backend: 'wasm' } : summary());
        return session;
      }
      // Backend switched (or sessions were released) while loading: drop this session and
      // build a fresh one on the new backend. Never re-enter getSession here — `inflight`
      // still holds this very promise, which would deadlock the caller.
      await session.release().catch(() => undefined);
    }
  } catch (error) {
    const progress = { ...snapshot.progress };
    delete progress[spec.id];
    emit({ progress });
    if (error instanceof AppError) throw error;
    throw new AppError(`Không khởi tạo được model "${spec.id}": ${reasonOf(error)}`);
  }
}

async function createSession(ort: OrtModule, buffer: ArrayBuffer, backend: Backend): Promise<{ session: InferenceSession; fellBack: boolean }> {
  try {
    return { session: await ort.InferenceSession.create(buffer, { executionProviders: [backend] }), fellBack: false };
  } catch (error) {
    if (backend !== 'webgpu') throw error;
    // WebGPU could not initialise on this device — the same module still carries the WASM backend.
    return { session: await ort.InferenceSession.create(buffer, { executionProviders: ['wasm'] }), fellBack: true };
  }
}

/** Switches WASM ↔ WebGPU. Existing sessions are released and re-created on demand. */
export async function setBackend(backend: Backend): Promise<void> {
  if (backend === snapshot.backend) return;
  writeJson(PREF_BACKEND, backend);
  await releaseSessions(backend);
}

export async function setOfflineStore(enabled: boolean): Promise<void> {
  await setOfflineStoreEnabled(enabled);
  emit({ offlineStore: isOfflineStoreEnabled() });
}

/** Releases every cached session (the "free memory" button, also used when switching backend). */
export async function disposeAll(): Promise<void> {
  await releaseSessions();
}

async function releaseSessions(nextBackend?: Backend): Promise<void> {
  // Bump generation and update backend synchronously before yielding so any in-flight
  // loadSession retry loop sees the new backend immediately instead of the stale one.
  generation += 1;
  const all = [...sessions.values()];
  sessions.clear();
  loadedSpecs.clear();
  emit(nextBackend ? { ...summary(), backend: nextBackend } : summary());
  await Promise.all(all.map((session) => session.release().catch(() => undefined)));
}

export async function clearAllOfflineData(): Promise<void> {
  await clearOfflineStore();
}

function summary(): Partial<RuntimeSnapshot> {
  const models = [...loadedSpecs.values()];
  const progress = { ...snapshot.progress };
  for (const spec of models) delete progress[spec.id]; // keep entries of models still loading
  return { models, totalBytes: models.reduce((sum, spec) => sum + spec.bytes, 0), progress };
}

/** Turns a low-level failure into a Vietnamese hint that names the likely cause. */
function reasonOf(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/Failed to fetch|NetworkError|network/i.test(message)) return 'mất kết nối mạng hoặc thiếu file (kiểm tra thư mục /ort và /models).';
  if (/import|module|wasm|WebAssembly/i.test(message)) return 'trình duyệt không nạp được runtime WASM — kiểm tra thư mục /ort.';
  return message;
}
