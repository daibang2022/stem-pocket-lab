import { useState } from 'react';
import type { BenchmarkReport } from '../../selftest/benchmarkReport';
import { copyBenchmarkReport, downloadBenchmarkReport } from '../../selftest/benchmarkReport';
import { Button } from '../ui';

interface Props {
  report: BenchmarkReport;
}

const ms = (value: number | null): string => (value === null ? '—' : `${value.toFixed(1)} ms`);

const STATUS: Record<BenchmarkReport['summary']['status'], string> = {
  passed: 'Đạt',
  failed: 'Chưa đạt',
  empty: 'Chưa có dữ liệu',
};

/** Benchmark KPI strip + JSON export for the self-test page. */
export function BenchmarkPanel({ report }: Props) {
  const [status, setStatus] = useState<string | null>(null);
  const { summary, environment } = report;

  const copy = async (): Promise<void> => {
    const ok = await copyBenchmarkReport(report);
    setStatus(ok ? 'Đã sao chép JSON vào clipboard.' : 'Trình duyệt không cho ghi clipboard — hãy dùng "Tải JSON".');
  };

  const download = (): void => {
    try {
      downloadBenchmarkReport(report);
      setStatus('Đã tải file JSON.');
    } catch {
      setStatus('Không tạo được file JSON.');
    }
  };

  return (
    <section className="benchmark" aria-label="Benchmark">
      <header className="benchmark__head">
        <h2>Benchmark</h2>
        <span className="benchmark__badge" data-status={summary.status}>
          {STATUS[summary.status]}
        </span>
      </header>
      <p className="benchmark__sub">Kiểm tra khả năng chạy mô hình trên trình duyệt, không đánh giá độ chính xác nhận dạng.</p>

      <dl className="benchmark__kpis">
        <div className="benchmark__kpi">
          <dt>Kết quả</dt>
          <dd>
            {summary.passed}/{summary.checks}
            <small>
              {summary.failed} lỗi · {summary.measuredWarmChecks} lượt nóng đo được
            </small>
          </dd>
        </div>
        <div className="benchmark__kpi">
          <dt>Dung lượng mô hình</dt>
          <dd>
            {summary.uniqueModelMiB.toFixed(2)} MiB
            <small>{summary.uniqueModelBytes.toLocaleString('vi-VN')} byte · đã khử trùng lặp</small>
          </dd>
        </div>
        <div className="benchmark__kpi">
          <dt>Trung vị lượt nóng</dt>
          <dd>
            {ms(summary.medianWarmMs)}
            <small>pass 2 trên session đã khởi tạo</small>
          </dd>
        </div>
        <div className="benchmark__kpi">
          <dt>Tổng thời gian nóng</dt>
          <dd>
            {ms(summary.totalWarmMs)}
            <small>chỉ tính các mục đạt</small>
          </dd>
        </div>
      </dl>

      <div className="benchmark__actions">
        <Button size="sm" icon="copy" onClick={() => void copy()}>
          Sao chép JSON
        </Button>
        <Button size="sm" icon="download" onClick={download}>
          Tải JSON
        </Button>
        <span className="benchmark__status" role="status">
          {status ?? ''}
        </span>
      </div>

      <ul className="benchmark__notes">
        <li>
          <strong>Cold wall</strong>: lượt 1 từ lúc gọi model tới khi giải mã xong, gồm tải model và khởi tạo session.
        </li>
        <li>
          <strong>Lượt nóng</strong>: lượt 2 trên cùng session, cùng ảnh và tham số, không tải lại.
        </li>
        <li>
          Dung lượng mô hình là byte khai báo đã khử trùng lặp theo id — không phải lưu lượng mạng (model đã cache thì tải 0 byte).
        </li>
        <li>
          Backend: <strong>{environment.backend}</strong> · {report.runtime} · schema v{report.schemaVersion}
        </li>
      </ul>
    </section>
  );
}
