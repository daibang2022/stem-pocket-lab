import type { ReactNode } from 'react';
import type { DetailRow, LensResult } from '../core/lensTypes';
import type { RuntimeSnapshot } from '../core/ortSession';
import { bytesToMiB } from '../core/exportUtils';
import type { Runner } from '../hooks/useLensRunner';
import { Banner, Button, Spinner, cx } from './ui';

interface Props {
  result: LensResult<any> | null;
  status: Runner['status'];
  error: string | null;
  runtime: RuntimeSnapshot;
  onCopy: () => void;
  onExport: () => void;
  exportLabel: string;
  onRerun: () => void;
  /** Mode-specific actions rendered under the result (e.g. "send to another lens"). */
  extra?: ReactNode;
}

const CONF_WORDS: Array<[number, string]> = [
  [0.8, 'Rất tin cậy'],
  [0.6, 'Khá tin cậy'],
  [0.4, 'Trung bình'],
  [0, 'Thấp — nên kiểm tra lại'],
];

/** Words for a confidence value; a result the lens itself does not vouch for is never called reliable. */
function confLabel(value: number | null, reliable: boolean): string {
  const tier = CONF_WORDS.find(([threshold]) => (value ?? 0) >= threshold)?.[1];
  return reliable || value === null ? (tier ?? '') : 'Chưa chắc — nên kiểm tra lại';
}

export function ResultPanel({ result, status, error, runtime, onCopy, onExport, exportLabel, onRerun, extra }: Props) {
  const busy = status === 'loading' || status === 'running';
  const confidence = result?.confidence ?? null;
  const stale = busy && !!result;
  return (
    <section className="result" aria-live="polite" aria-busy={busy}>
      <header className="result__head">
        <h2>Kết quả</h2>
        <Button size="sm" variant="ghost" icon="refresh" onClick={onRerun} disabled={busy}>
          Chạy lại
        </Button>
      </header>

      {error && <Banner tone="error">{error}</Banner>}
      {!result && busy && (
        <div className="result__waiting">
          <Spinner label={status === 'loading' ? 'Đang tải và khởi tạo model…' : 'Đang xử lý ảnh…'} />
        </div>
      )}
      {!result && !busy && !error && <p className="result__empty">Thêm ảnh để mô hình phân tích.</p>}

      {result && (
        <article className={cx('result__card', stale && 'is-stale')}>
          <p className="result__display">{result.display}</p>
          {result.detail && <p className="result__detail">{result.detail}</p>}
          {result.confidence !== null && Number.isFinite(result.confidence) && (
            <div className="confidence" aria-label={`Độ tin cậy ${Math.round(result.confidence * 100)}%`}>
              <span className="confidence__track">
                <span className="confidence__fill" style={{ width: `${Math.round(Math.min(1, Math.max(0, result.confidence)) * 100)}%` }} data-ok={result.reliable} />
              </span>
              <span className="confidence__text">
                {Math.round((confidence ?? 0) * 100)}% · {confLabel(confidence, result.reliable)}
              </span>
            </div>
          )}
          {result.warnings.map((warning) => (
            <Banner key={warning} tone="warn">
              {warning}
            </Banner>
          ))}
          {result.rows.length > 0 && (
            <dl className="result__rows">
              {result.rows.map((row: DetailRow) => (
                <div key={row.label}>
                  <dt>{row.label}</dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
          )}
          <ul className="stats" aria-label="Thống kê suy luận">
            <li className="stats__chip">
              backend: <strong>{runtime.backend === 'webgpu' ? 'WebGPU' : 'WASM'}</strong>
            </li>
            {Object.entries(result.meta.times).map(([id, ms]) => (
              <li key={id} className="stats__chip" title={`Số lần chạy: ${result.meta.runs[id] ?? 1}`}>
                {id}: <strong>{ms} ms</strong>
              </li>
            ))}
            {runtime.models.length > 0 && (
              <li className="stats__chip">
                model đã tải: <strong>{bytesToMiB(runtime.totalBytes)}</strong>
              </li>
            )}
          </ul>
          <div className="result__actions">
            <Button variant="primary" icon="copy" onClick={onCopy}>
              Copy kết quả
            </Button>
            <Button icon="download" onClick={onExport}>
              {exportLabel}
            </Button>
          </div>
          {extra}
        </article>
      )}
    </section>
  );
}
