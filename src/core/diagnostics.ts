/**
 * Lightweight in-app error log: uncaught errors, unhandled rejections, failed
 * resource loads and console.error calls from any script on the page. Shown on
 * the diagnostics page and included in the self-test report, so "no red console"
 * can be verified without opening DevTools.
 */
export interface DiagnosticRecord {
  at: number;
  kind: 'error' | 'rejection' | 'console' | 'resource';
  message: string;
}

const records: DiagnosticRecord[] = [];
const MAX_RECORDS = 50;
let installed = false;

function add(kind: DiagnosticRecord['kind'], message: unknown): void {
  const text = typeof message === 'string' ? message : safeStringify(message);
  records.push({ at: Date.now(), kind, message: text.slice(0, 600) });
  if (records.length > MAX_RECORDS) records.shift();
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

const describe = (reason: unknown): string =>
  reason instanceof Error ? `${reason.name}: ${reason.message}` : reason instanceof Event ? `event ${reason.type}` : safeStringify(reason);

export function installDiagnostics(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  // capture phase so failed <img>/<script>/<link> loads are seen too
  window.addEventListener('error', (event) => {
    const target = event.target as (EventTarget & { src?: string; href?: string }) | null;
    const url = target && 'src' in target ? target.src : target && 'href' in target ? target.href : '';
    if (url) add('resource', `Failed to load ${url}`);
    else add('error', event.message || 'Unknown error');
  }, true);
  window.addEventListener('unhandledrejection', (event) => add('rejection', describe(event.reason)));
  const original = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    add('console', args.map(describe).join(' '));
    original(...args);
  };
}

export function getDiagnostics(): DiagnosticRecord[] {
  return [...records];
}

export function clearDiagnostics(): void {
  records.length = 0;
}

/** Resources that answered with HTTP ≥ 400 (Chromium exposes responseStatus in resource timing). */
export function failedResources(): string[] {
  const failed: string[] = [];
  if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') return failed;
  for (const entry of performance.getEntriesByType('resource') as PerformanceResourceTiming[]) {
    const status = (entry as PerformanceResourceTiming & { responseStatus?: number }).responseStatus;
    if (status !== undefined && status >= 400) failed.push(`${status} ${entry.name}`);
  }
  return failed;
}
