/**
 * Pure benchmark helpers for the self-test suite: no DOM, no ONNX, no side effects.
 * Everything here is unit-testable in Node (see tests/benchmark.test.mjs).
 */

export const MIB = 1024 * 1024;

export interface ModelRef {
  id: string;
  bytes: number;
}

/** JSON-safe snapshot of one self-test check (never carries a canvas or a LensResult). */
export interface BenchmarkCheck {
  id: string;
  name: string;
  passed: boolean;
  backend: string;
  /** Cold wall time of pass 1, incl. download / session init, ms. */
  wallMs: number;
  /** Pure inference time summed over both passes, ms. */
  ms: number;
  /** Pass 2 on the cached session, ms. `null` when it could not be measured. */
  warmMs: number | null;
  modelBytes: number;
  models: ModelRef[];
  finite: boolean;
  confidence: number | null;
  error?: string;
}

export interface BenchmarkSummary {
  status: 'passed' | 'failed' | 'empty';
  checks: number;
  passed: number;
  failed: number;
  /** Passed checks that carry a valid warmMs. */
  measuredWarmChecks: number;
  uniqueModelBytes: number;
  uniqueModelMiB: number;
  totalWarmMs: number | null;
  medianWarmMs: number | null;
}

export interface ModelFootprint {
  models: ModelRef[];
  bytes: number;
  mib: number;
}

export const toMiB = (bytes: number): number => bytes / MIB;

const isValidBytes = (value: number): boolean => Number.isFinite(value) && value >= 0;

/**
 * Deduplicates models by canonical `id`, keeping first-seen order.
 * The same id declared with two different sizes is a bug, not a duplicate.
 */
export function uniqueModels(models: readonly ModelRef[]): ModelRef[] {
  const seen = new Map<string, ModelRef>();
  for (const model of models) {
    if (!isValidBytes(model.bytes)) throw new Error(`Model "${model.id}" has an invalid byte size: ${model.bytes}`);
    const known = seen.get(model.id);
    if (!known) {
      seen.set(model.id, { id: model.id, bytes: model.bytes });
      continue;
    }
    if (known.bytes !== model.bytes) {
      throw new Error(`Model "${model.id}" declared with two sizes: ${known.bytes} and ${model.bytes}`);
    }
  }
  return [...seen.values()];
}

/** Declared footprint of a set of models, deduplicated by id. */
export function modelFootprint(models: readonly ModelRef[]): ModelFootprint {
  const unique = uniqueModels(models);
  const bytes = unique.reduce((sum, model) => sum + model.bytes, 0);
  return { models: unique, bytes, mib: toMiB(bytes) };
}

/** True statistical median of the finite values, or `null` when there are none. */
export function median(values: readonly number[]): number | null {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Runs `run` once and reports how long it took, keeping its return value. */
export async function measureWarmRun<T>(run: () => Promise<T>): Promise<{ value: T; warmMs: number }> {
  const started = performance.now();
  const value = await run();
  return { value, warmMs: Math.max(0, performance.now() - started) };
}

const isValidMs = (value: number | null): value is number => value !== null && Number.isFinite(value) && value >= 0;

/**
 * Aggregates checks. Only passed checks with a valid `warmMs` count toward the warm
 * timings; values are summed and medianed unrounded so the report stays exact.
 */
export function summarize(checks: readonly BenchmarkCheck[]): BenchmarkSummary {
  const passed = checks.filter((check) => check.passed).length;
  const failed = checks.length - passed;
  const warm: number[] = [];
  for (const check of checks) {
    if (check.passed && isValidMs(check.warmMs)) warm.push(check.warmMs);
  }
  const footprint = modelFootprint(checks.flatMap((check) => check.models));
  return {
    status: checks.length === 0 ? 'empty' : failed === 0 ? 'passed' : 'failed',
    checks: checks.length,
    passed,
    failed,
    measuredWarmChecks: warm.length,
    uniqueModelBytes: footprint.bytes,
    uniqueModelMiB: footprint.mib,
    totalWarmMs: warm.length === 0 ? null : warm.reduce((sum, value) => sum + value, 0),
    medianWarmMs: median(warm),
  };
}
