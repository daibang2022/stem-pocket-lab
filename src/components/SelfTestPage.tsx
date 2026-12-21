import { useEffect, useRef, useState } from 'react';
import type { EffectiveTheme } from '../hooks/useTheme';
import type { ModeCheck, SelfTestReport } from '../selftest/runSelfTest';
import { runSelfTest } from '../selftest/runSelfTest';
import { fitContain } from '../overlay/overlayDraw';
import { Banner, Button, Spinner } from './ui';
import { STAGE_BACKGROUND } from './Stage';
import { BenchmarkPanel } from './selftest/BenchmarkPanel';

interface Props {
  theme: EffectiveTheme;
}

interface State {
  running: boolean;
  log: string[];
  report: SelfTestReport | null;
  error: string | null;
}

const pct = (value: number | null): string => (value === null ? '—' : `${Math.round(value * 100)}%`);

function Thumb({ check, theme }: { check: ModeCheck; theme: EffectiveTheme }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = STAGE_BACKGROUND[theme];
    ctx.fillRect(0, 0, w, h);
    const frame = fitContain(w, h, check.image.width, check.image.height);
    ctx.drawImage(check.image, frame.x, frame.y, frame.width, frame.height);
  }, [check, theme]);
  return <canvas ref={ref} width={200} height={150} className="selftest__thumb" role="img" aria-label={`Ảnh mẫu ${check.lensName}`} />;
}

/** Diagnostics: real inference of every lens on a synthetic canvas image, with session-leak check. */
export default function SelfTestPage({ theme }: Props) {
  const [state, setState] = useState<State>({ running: false, log: [], report: null, error: null });

  const run = async (): Promise<void> => {
    setState({ running: true, log: [], report: null, error: null });
    try {
      const report = await runSelfTest((label) => setState((s) => ({ ...s, log: [...s.log, `• ${label}`] })));
      setState((s) => ({ ...s, running: false, report }));
      (window as unknown as { __SPL_SELFTEST__?: SelfTestReport }).__SPL_SELFTEST__ = report;
      (window as unknown as { __SPL_BENCHMARK__?: SelfTestReport['benchmark'] }).__SPL_BENCHMARK__ = report.benchmark;
    } catch (error) {
      setState((s) => ({ ...s, running: false, error: error instanceof Error ? error.message : String(error) }));
    }
  };

  const { report } = state;
  return (
    <div className="page selftest">
      <header className="lens__head">
        <h1>Chẩn đoán model</h1>
        <p>Chạy suy luận thật từng công cụ với một ảnh canvas tổng hợp (không cần ảnh thật), kiểm tra đầu ra hữu hạn, không crash và không rò session.</p>
      </header>
      <div className="selftest__bar">
        <Button variant="primary" icon="refresh" onClick={() => void run()} disabled={state.running}>
          {state.running ? 'Đang chạy…' : 'Chạy kiểm tra'}
        </Button>
        {state.running && <Spinner label="Đang tải model và suy luận…" />}
      </div>
      {report && (
        <Banner tone={report.allOk ? 'ok' : 'error'}>
          {report.allOk
            ? `${report.checks.filter((c) => c.ok).length}/${report.checks.length} chế độ chạy suy luận thành công`
            : 'Có mục chưa đạt — xem bảng bên dưới.'}{' '}
          · {report.distinctModels} mô hình · {report.sessionsAfter} session ({report.sessionLeak ? 'CÓ RÒ session' : 'không phát hiện rò rỉ session'}) · {report.errors.length} lỗi console · {report.failedRequests.length} request lỗi.
        </Banner>
      )}
      {state.error && <Banner tone="error">{state.error}</Banner>}
      {report && (report.errors.length > 0 || report.failedRequests.length > 0) && (
        <Banner tone="error">
          <strong>Lỗi trong phiên này:</strong>
          <ul className="selftest__errors">
            {report.failedRequests.map((item) => (
              <li key={item}>request {item}</li>
            ))}
            {report.errors.map((item) => (
              <li key={`${item.at}-${item.message}`}>[{item.kind}] {item.message}</li>
            ))}
          </ul>
        </Banner>
      )}
      {state.running && state.log.length > 0 && <pre className="selftest__log">{state.log.join('\n')}</pre>}
      {!state.running && state.log.length > 0 && (
        <details className="selftest__details">
          <summary>Nhật ký kiểm tra ({state.log.length} bước)</summary>
          <pre className="selftest__log">{state.log.join('\n')}</pre>
        </details>
      )}
      {report && <BenchmarkPanel report={report.benchmark} />}
      {report && (
        <div className="selftest__table-wrap">
          <table className="selftest__table">
            <thead>
              <tr>
                <th>Công cụ</th>
                <th>Kết quả</th>
                <th>Hữu hạn</th>
                <th>Tin cậy</th>
                <th>Suy luận</th>
                <th>Lượt nóng</th>
                <th>Backend</th>
              </tr>
            </thead>
            <tbody>
              {report.checks.map((check) => (
                <tr key={`${check.lensId}/${check.modeId}`} data-ok={check.ok}>
                  <td>
                    <Thumb check={check} theme={theme} />
                    <strong>{check.lensName}</strong>
                    <small>
                      {check.modeName} · {check.modelId}
                    </small>
                  </td>
                  <td>
                    <strong>{check.display}</strong>
                    {check.error && <small className="selftest__err">{check.error}</small>}
                    {check.warnings.map((w) => (
                      <small key={w}>{w}</small>
                    ))}
                  </td>
                  <td>{check.finite ? `✓ ${check.numbers} số` : '✗ NaN/∞'}</td>
                  <td>{pct(check.confidence)}</td>
                  <td>
                    {check.ms} ms
                    <small>(lần đầu incl. tải model: {check.wallMs} ms)</small>
                  </td>
                  <td>{check.warmMs === null ? '—' : `${check.warmMs.toFixed(1)} ms`}</td>
                  <td>{check.backend}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="drawer__note">Ảnh mẫu chỉ kiểm chứng đường chạy mô hình (tải model, preprocessing, hậu xử lý, overlay), không thay thế đánh giá độ chính xác trên ảnh thật.</p>
    </div>
  );
}
