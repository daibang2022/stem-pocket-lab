import type { InferenceSession } from 'onnxruntime-web';
import type { AnyMode, LensResult, ModelSpec, RunContext } from '../core/lensTypes';
import { ModelRunner } from '../core/infer';
import { getOrt } from '../core/ortLoader';
import { disposeAll, getSession, getRuntimeSnapshot, getSessionCount } from '../core/ortSession';
import { LENSES } from '../lenses/registry';
import { failedResources, getDiagnostics, type DiagnosticRecord } from '../core/diagnostics';
import { measureWarmRun, modelFootprint, type BenchmarkCheck, type ModelRef } from './benchmark';
import { createBenchmarkReport, type BenchmarkReport } from './benchmarkReport';

export interface ModeCheck {
  lensId: string;
  lensName: string;
  modeId: string;
  modeName: string;
  modelId: string;
  ok: boolean;
  error: string | null;
  /** Pure inference time (sum of all model calls), ms. */
  ms: number;
  /** Wall time of the first run incl. download / session init, ms. */
  wallMs: number;
  /** Pass 2 on the cached session, ms. `null` when it could not be measured. */
  warmMs: number | null;
  /** Declared ONNX bytes of the models this mode actually ran. */
  modelBytes: number;
  /** The models this mode actually ran (deduplicated by id). */
  models: readonly ModelRef[];
  display: string;
  reliable: boolean;
  confidence: number | null;
  warnings: string[];
  /** Every numeric model output is finite. */
  finite: boolean;
  /** How many numeric outputs were inspected. */
  numbers: number;
  /** Inference calls per model id over both passes (≥ 2 each: the second pass reused the session). */
  runs: Record<string, number>;
  backend: string;
  image: HTMLCanvasElement;
  result: LensResult<any> | null;
  /** The sample is a drawing the model is expected to reject: a low-confidence answer passes. */
  expectUnreliable: boolean;
}

export interface SelfTestReport {
  checks: ModeCheck[];
  distinctModels: number;
  /** Sessions alive for the models this run used — must equal `distinctModels` (one session per model). */
  sessionsAfter: number;
  sessionLeak: boolean;
  /** console.error / uncaught errors / failed resource loads recorded during the session. */
  errors: DiagnosticRecord[];
  failedRequests: string[];
  allOk: boolean;
  /** JSON-safe benchmark snapshot of this run. */
  benchmark: BenchmarkReport;
}

/** Walks raw model outputs and collects every number (canvases and bookkeeping objects are skipped). */
function collectNumbers(value: unknown, out: number[]): void {
  if (typeof value === 'number') {
    out.push(value);
    return;
  }
  if (typeof value !== 'object' || value === null || value instanceof HTMLCanvasElement) return;
  if (ArrayBuffer.isView(value)) {
    for (const item of value as unknown as Iterable<number>) collectNumbers(item, out);
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === 'cleanReport' || key === 'meta') continue; // NaN share is *reported* there, not a model output
    collectNumbers(child, out);
  }
}

/** Maps the model ids a run actually used back onto the specs the mode declares. */
function usedFootprint(mode: AnyMode, runs: Record<string, number>): { models: ModelRef[]; bytes: number } {
  const specs = new Map([mode.model, ...(mode.extraModels ?? [])].map((spec) => [spec.id, spec]));
  const picked = Object.keys(runs)
    .map((id) => specs.get(id))
    .filter((spec): spec is ModelSpec => spec !== undefined);
  const footprint = modelFootprint(picked.length > 0 ? picked : [mode.model]);
  return { models: footprint.models, bytes: footprint.bytes };
}

/** ModeCheck → the JSON-safe shape the benchmark report carries. */
function toBenchmarkCheck(check: ModeCheck): BenchmarkCheck {
  return {
    id: `${check.lensId}/${check.modeId}`,
    name: `${check.lensName} · ${check.modeName}`,
    passed: check.ok,
    backend: check.backend,
    wallMs: check.wallMs,
    ms: check.ms,
    warmMs: check.warmMs,
    modelBytes: check.modelBytes,
    models: [...check.models],
    finite: check.finite,
    confidence: check.confidence,
    error: check.error ?? undefined,
  };
}

async function checkMode(mode: AnyMode, lensName: string, lensId: string, used: Set<string>, onProgress: (label: string) => void): Promise<ModeCheck> {
  const image = mode.sample.make();
  // A sample may assume its own params (e.g. the two reference marks it shows), and the
  // self-test may add params the UI keeps off by default (e.g. the clean-up model).
  const params = { ...mode.defaultParams, ...(mode.sample.params ?? {}), ...(mode.sample.selftestParams ?? {}) };
  const expectUnreliable = mode.sample.expectUnreliable === true;
  const base: ModeCheck = {
    lensId, lensName, modeId: mode.id, modeName: mode.name, modelId: mode.model.id,
    ok: false, error: null, ms: 0, wallMs: 0, warmMs: null, modelBytes: 0, models: [],
    display: '', reliable: false, confidence: null, warnings: [], finite: false, numbers: 0,
    backend: getRuntimeSnapshot().backend, runs: {}, image, result: null, expectUnreliable,
  };
  try {
    const ort = await getOrt(getRuntimeSnapshot().backend);
    // every model a mode asks for is recorded, so the session count can be compared with it
    const track = async (spec: ModelSpec): Promise<InferenceSession> => {
      const session = await getSession(spec);
      used.add(spec.id);
      return session;
    };
    const ctx: RunContext = { image, ort, runner: new ModelRunner(track), debug: false };
    onProgress(`${lensName} · ${mode.name}: chạy suy luận…`);
    // Pass 1 (cold): wall time stops before the warm pass so it only covers download + init + run.
    const started = performance.now();
    const raw = await mode.run(ctx, params);
    const wallMs = Math.round(performance.now() - started);
    const result = mode.decode(raw, params, { image, debug: false, stats: { backend: getRuntimeSnapshot().backend, loadedModels: 0, loadedBytes: 0 } });
    const numbers: number[] = [];
    collectNumbers(raw, numbers);
    // Pass 2 (warm): must reuse the cached session instead of creating a new one.
    const second = await measureWarmRun(() => mode.run(ctx, params));
    const secondNumbers: number[] = [];
    collectNumbers(second.value, secondNumbers);
    const finite = numbers.every((n) => Number.isFinite(n)) && secondNumbers.every((n) => Number.isFinite(n));
    const runs = ctx.runner.snapshot().runs;
    const footprint = usedFootprint(mode, runs);
    // A positive sample must come back reliable; the negative one only has to stay finite.
    const ok = finite && result.display.length > 0 && (expectUnreliable || result.reliable);
    return {
      ...base,
      ok,
      ms: Object.values(ctx.runner.times).reduce((a, b) => a + b, 0),
      wallMs,
      warmMs: second.warmMs,
      modelBytes: footprint.bytes,
      models: footprint.models,
      display: result.display,
      reliable: result.reliable,
      confidence: result.confidence,
      warnings: result.warnings,
      finite,
      numbers: numbers.length + secondNumbers.length,
      runs,
      result,
    };
  } catch (error) {
    return { ...base, error: error instanceof Error ? error.message : String(error) };
  }
}

/** Runs every registered mode on its synthetic sample image (real ONNX inference in the browser). */
export async function runSelfTest(onProgress: (label: string) => void): Promise<SelfTestReport> {
  const startedAt = new Date().toISOString();
  const checks: ModeCheck[] = [];
  const used = new Set<string>();
  // Start from a clean slate so the session count at the end measures this run only.
  await disposeAll();
  for (const lens of LENSES) {
    for (const mode of lens.modes) checks.push(await checkMode(mode, lens.name, lens.id, used, onProgress));
  }
  // One session per model, no matter how many inferences ran: a live session for a model that
  // was never requested, or more sessions than models, would mean a leak.
  const sessionsAfter = getSessionCount();
  const sessionLeak = sessionsAfter !== used.size || checks.some((check) => Object.values(check.runs).some((n) => n < 2));
  const errors = getDiagnostics();
  const failedRequests = failedResources();
  const allOk = checks.every((c) => c.ok) && !sessionLeak && errors.length === 0 && failedRequests.length === 0;
  const benchmark = createBenchmarkReport(checks.map(toBenchmarkCheck), startedAt);
  return { checks, distinctModels: used.size, sessionsAfter, sessionLeak, errors, failedRequests, allOk, benchmark };
}
