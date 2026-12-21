import type { HistoryItem } from '../core/history';
import { Button } from './ui';
import { Icon } from './Icon';

interface Props {
  items: HistoryItem[];
  onRestore: (item: HistoryItem) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
}

const relative = new Intl.RelativeTimeFormat('vi', { numeric: 'auto' });

function timeAgo(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (Math.abs(minutes) < 1) return 'vừa xong';
  if (Math.abs(minutes) < 60) return relative.format(-minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(-hours, 'hour');
  return relative.format(-Math.round(hours / 24), 'day');
}

/** Horizontal strip of the last results (max 20, kept in localStorage). */
export function HistoryStrip({ items, onRestore, onRemove, onClear }: Props) {
  if (items.length === 0) return null;
  return (
    <section className="history" aria-label="Lịch sử kết quả">
      <header className="history__head">
        <h2>
          <Icon name="history" size={18} /> Kết quả gần đây <small>{items.length}/20</small>
        </h2>
        <Button size="sm" variant="ghost" icon="trash" onClick={onClear}>
          Xoá hết
        </Button>
      </header>
      <ul className="history__list">
        {items.map((item) => (
          <li key={item.id} className="history__item">
            <button type="button" className="history__card" onClick={() => onRestore(item)} title="Mở lại ảnh này">
              <img src={item.thumb} alt="" width="72" height="72" loading="lazy" />
              <span className="history__text">
                <strong>{item.display}</strong>
                <small>
                  {item.lensName} · {timeAgo(item.at)}
                </small>
              </span>
            </button>
            <button type="button" className="history__remove" aria-label={`Xoá kết quả ${item.display}`} onClick={() => onRemove(item.id)}>
              <Icon name="close" size={14} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
