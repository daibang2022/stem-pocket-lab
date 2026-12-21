import type { HistoryItem } from '../core/history';
import type { Lens } from '../core/lensTypes';
import type { RuntimeSnapshot } from '../core/ortSession';
import { LensPicker } from './LensPicker';
import { HistoryStrip } from './HistoryStrip';
import { Icon } from './Icon';

interface Props {
  runtime: RuntimeSnapshot;
  onPick: (lens: Lens) => void;
  history: HistoryItem[];
  onRestore: (item: HistoryItem) => void;
  onRemove: (id: string) => void;
  onClearHistory: () => void;
}

/** Landing page: short pitch, the lens cards and recent results. */
export function HomePage({ runtime, onPick, history, onRestore, onRemove, onClearHistory }: Props) {
  return (
    <div className="page home">
      <section className="hero">
        <span className="hero__eyebrow">
          <Icon name="flask" size={16} /> Phòng thí nghiệm STEM trong túi
        </span>
        <h1>
          Đo, đọc và nắn ảnh
          <br />
          ngay trên thiết bị của bạn
        </h1>
        <p>Chọn một công cụ rồi thả ảnh vào — mô hình AI chạy hoàn toàn trong trình duyệt, nhanh, riêng tư và dùng được offline.</p>
        <ul className="hero__points">
          <li>
            <Icon name="shield" size={16} /> Ảnh không rời khỏi thiết bị
          </li>
          <li>
            <Icon name="cpu" size={16} /> onnxruntime-web · WASM / WebGPU
          </li>
          <li>
            <Icon name="download" size={16} /> Cài được như ứng dụng (PWA)
          </li>
        </ul>
      </section>
      <LensPicker runtime={runtime} onPick={onPick} />
      <HistoryStrip items={history} onRestore={onRestore} onRemove={onRemove} onClear={onClearHistory} />
      <footer className="home__foot">
        <a href="#/selftest">Chẩn đoán model</a>
        <span>Model ONNX · Apache-2.0 · độ chính xác tham khảo trong từng công cụ</span>
      </footer>
    </div>
  );
}
