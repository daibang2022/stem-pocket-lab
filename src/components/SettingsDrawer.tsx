import { useEffect, useState } from 'react';
import type { RuntimeSnapshot } from '../core/ortSession';
import { clearAllOfflineData, disposeAll, setBackend, setOfflineStore } from '../core/ortSession';
import { bytesToMiB } from '../core/exportUtils';
import type { ThemeChoice } from '../hooks/useTheme';
import { Banner, Button, Toggle } from './ui';
import { Icon } from './Icon';

interface Props {
  open: boolean;
  onClose: () => void;
  theme: ThemeChoice;
  onTheme: (theme: ThemeChoice) => void;
  runtime: RuntimeSnapshot;
  onHistoryCleared: () => void;
  canInstall: boolean;
  onInstall: () => void;
}

const THEMES: Array<{ value: ThemeChoice; label: string }> = [
  { value: 'system', label: 'Hệ thống' },
  { value: 'light', label: 'Sáng' },
  { value: 'dark', label: 'Tối' },
];

/** Slide-over with theme, backend, offline storage and memory controls. */
export function SettingsDrawer({ open, onClose, theme, onTheme, runtime, onHistoryCleared, canInstall, onInstall }: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const run = async (task: () => Promise<unknown>, done: string): Promise<void> => {
    setBusy(true);
    setMessage(null);
    try {
      await task();
      setMessage(done);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const loadedMiB = bytesToMiB(runtime.totalBytes);

  return (
    <div className="drawer" role="dialog" aria-modal="true" aria-label="Cài đặt">
      <div className="drawer__backdrop" onClick={onClose} />
      <aside className="drawer__panel">
        <header className="drawer__head">
          <h2>Cài đặt</h2>
          <Button size="sm" variant="ghost" icon="close" aria-label="Đóng" onClick={onClose} />
        </header>

        <section className="drawer__section">
          <h3>Giao diện</h3>
          <div className="segmented" role="group" aria-label="Chủ đề màu">
            {THEMES.map((item) => (
              <button key={item.value} type="button" className={`segmented__item${theme === item.value ? ' is-active' : ''}`} aria-pressed={theme === item.value} onClick={() => onTheme(item.value)}>
                {item.label}
              </button>
            ))}
          </div>
        </section>

        <section className="drawer__section">
          <h3>Backend suy luận</h3>
          <div className="segmented" role="group" aria-label="Backend">
            <button type="button" className={`segmented__item${runtime.backend === 'wasm' ? ' is-active' : ''}`} disabled={busy} aria-pressed={runtime.backend === 'wasm'} onClick={() => void run(() => setBackend('wasm'), 'Đã chuyển sang WASM.')}>
              WASM
            </button>
            <button type="button" className={`segmented__item${runtime.backend === 'webgpu' ? ' is-active' : ''}`} disabled={busy || !runtime.webgpuAvailable} aria-pressed={runtime.backend === 'webgpu'} title={runtime.webgpuAvailable ? 'Dùng GPU (thử nghiệm)' : 'Trình duyệt này chưa hỗ trợ WebGPU'} onClick={() => void run(() => setBackend('webgpu'), 'Đã chuyển sang WebGPU.')}>
              WebGPU
            </button>
          </div>
          <p className="drawer__note">WASM ổn định trên mọi thiết bị. WebGPU nhanh hơn trên máy có GPU nhưng chưa được hỗ trợ rộng rãi. Đổi backend sẽ giải phóng các model đã tải.</p>
        </section>

        <section className="drawer__section">
          <h3>Offline &amp; bộ nhớ</h3>
          <Toggle
            label="Lưu model & runtime để dùng offline"
            hint="Model và runtime ONNX (WASM) được ghi vào bộ nhớ đệm của trình duyệt ngay sau lần tải đầu tiên (Cache API). Tắt sẽ xoá toàn bộ."
            checked={runtime.offlineStore}
            onChange={(checked) => void run(() => setOfflineStore(checked), checked ? 'Đã bật lưu offline (model + runtime).' : 'Đã tắt và xoá dữ liệu offline.')}
          />
          <dl className="drawer__stats">
            <dt>Model đang trong RAM</dt>
            <dd>
              {runtime.models.length} model · {loadedMiB}
            </dd>
          </dl>
          <div className="drawer__actions">
            <Button size="sm" icon="layers" disabled={busy} onClick={() => void run(disposeAll, 'Đã giải phóng toàn bộ model khỏi RAM.')}>
              Giải phóng RAM
            </Button>
            <Button size="sm" icon="trash" disabled={busy} onClick={() => void run(clearAllOfflineData, 'Đã xoá model và runtime offline.')}>
              Xoá dữ liệu offline
            </Button>
            <Button
              size="sm"
              icon="history"
              disabled={busy}
              onClick={() => {
                onHistoryCleared();
                setMessage('Đã xoá lịch sử kết quả.');
              }}
            >
              Xoá lịch sử
            </Button>
          </div>
        </section>

        <section className="drawer__section">
          <h3>Ứng dụng</h3>
          {canInstall && (
            <Button size="sm" icon="download" onClick={onInstall}>
              Cài đặt ứng dụng
            </Button>
          )}
          <p className="drawer__note">
            <Icon name="shield" size={16} /> Ảnh không bao giờ rời khỏi thiết bị. Model ONNX (Apache-2.0) chạy bằng onnxruntime-web — WASM, chủ động tải theo từng công cụ.
          </p>
        </section>

        {message && <Banner tone="ok">{message}</Banner>}
      </aside>
    </div>
  );
}
