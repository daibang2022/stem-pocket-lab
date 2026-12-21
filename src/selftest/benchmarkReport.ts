import { summarize, type BenchmarkCheck, type BenchmarkSummary } from './benchmark';

/** Pinned to the onnxruntime-web version in package.json (kept as a constant: no fs in the browser). */
export const ORT_RUNTIME_VERSION = 'onnxruntime-web 1.31.1';
export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_APPLICATION = 'STEM Pocket Lab';
export interface BenchmarkEnvironment {
  userAgent: string;
  backend: string;
  hardwareConcurrency: number | null;
  deviceMemoryGiB: number | null;
  language: string;
  viewport: string;
  /** Set when the report was produced outside a browser (tests, CLI). */
  headless: boolean;
}


export interface BenchmarkMethodology {
  coldWall: string;
  warmPass: string;
  inferenceMs: string;
  modelFootprint: string;
  samples: string;
}
export interface BenchmarkReport {
  schemaVersion: number;
  application: string;
  startedAt: string;
  finishedAt: string;
  runtime: string;
  environment: BenchmarkEnvironment;
  methodology: BenchmarkMethodology;
  summary: BenchmarkSummary;
  checks: BenchmarkCheck[];
}

/** Reads a browser global without assuming it exists (Node, workers, locked-down browsers). */
function readEnvironment(backend: string): BenchmarkEnvironment {
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { deviceMemory?: number });
  const win = typeof window === 'undefined' ? undefined : window;
  return {
    userAgent: nav?.userAgent ?? 'unknown',
    backend,
    hardwareConcurrency: typeof nav?.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
    deviceMemoryGiB: typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : null,
    language: nav?.language ?? 'unknown',
    viewport: win ? `${win.innerWidth}×${win.innerHeight}` : 'unknown',
    headless: !win || typeof win.document === 'undefined',
  };
}

const METHODOLOGY: BenchmarkMethodology = {
  coldWall: 'Cold wall: pass 1 from the first model request to the decoded result, including download and session init.',
  warmPass: 'Warm pass (Lượt nóng): pass 2 on the already-initialised session, same image and params, no download.',
  inferenceMs: 'Inference ms: sum of the model calls over both passes, excluding preprocessing and post-processing.',
  modelFootprint: 'Model footprint: declared ONNX bytes deduplicated by model id. It is not the network transfer — cached models transfer 0 bytes.',
  samples: 'One synthetic canvas image per mode, generated in the browser; no photo leaves the device.',
};

/** Copies the JSON-safe fields only, so a stray canvas or LensResult can never leak in. */
function cloneCheck(check: BenchmarkCheck): BenchmarkCheck {
  const num = (value: number | null): number | null => (value === null || !Number.isFinite(value) ? null : Number(value));
  const copy: BenchmarkCheck = {
    id: String(check.id), name: String(check.name), passed: check.passed === true, backend: String(check.backend),
    wallMs: Number(check.wallMs), ms: Number(check.ms), warmMs: num(check.warmMs), modelBytes: Number(check.modelBytes),
    models: (check.models ?? []).map((model) => ({ id: String(model.id), bytes: Number(model.bytes) })),
    finite: check.finite === true, confidence: num(check.confidence),
  };
  if (typeof check.error === 'string' && check.error.length > 0) copy.error = check.error;
  return copy;
}

/** Builds a clean, JSON-safe report snapshot. Never mutates or structuredClones the input. */
export function createBenchmarkReport(checks: readonly BenchmarkCheck[], startedAt: string): BenchmarkReport {
  const cloned = checks.map(cloneCheck);
  // The backend is recorded per check; the environment repeats the first one seen.
  const environment = readEnvironment(cloned[0]?.backend ?? 'unknown');
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    application: REPORT_APPLICATION,
    startedAt,
    finishedAt: new Date().toISOString(),
    runtime: ORT_RUNTIME_VERSION,
    environment,
    methodology: { ...METHODOLOGY },
    summary: summarize(cloned),
    checks: cloned,
  };
}

export function serializeReport(report: BenchmarkReport): string {
  return JSON.stringify(report, null, 2);
}
/** Copies the report JSON to the clipboard; returns false when the browser blocks it. */
export async function copyBenchmarkReport(report: BenchmarkReport): Promise<boolean> {
  const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
  if (!clipboard?.writeText) return false;
  try {
    await clipboard.writeText(serializeReport(report));
    return true;
  } catch {
    return false;
  }
}

/** Downloads the report as JSON, revoking the object URL once the download has started. */
export function downloadBenchmarkReport(report: BenchmarkReport, filename = 'stem-pocket-lab-benchmark.json'): void {
  const blob = new Blob([serializeReport(report)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
