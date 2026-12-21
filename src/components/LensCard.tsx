import type { CSSProperties } from 'react';
import type { Lens } from '../core/lensTypes';
import type { RuntimeSnapshot } from '../core/ortSession';
import { bytesToMiB } from '../core/exportUtils';
import { lensModels, lensTotalBytes } from '../lenses/registry';
import { Icon } from './Icon';
export type ModelState = 'idle' | 'loading' | 'partial' | 'ready';

export interface ModelStatus {
  state: ModelState;
  text: string;
}

/** Download state of a lens's model(s) for cards, chips and the result panel. */
export function modelStatus(lens: Lens, runtime: RuntimeSnapshot): ModelStatus {
  const models = lensModels(lens);
  const loaded = models.filter((model) => runtime.models.some((m) => m.id === model.id));
  const downloading = models
    .map((model) => runtime.progress[model.id])
    .find((progress): progress is NonNullable<typeof progress> => progress !== undefined && (progress.phase === 'download' || progress.phase === 'cache'));
  const runtimeLoading = models.map((model) => runtime.progress[model.id]).find((progress) => progress?.phase === 'runtime');
  const initializing = models.map((model) => runtime.progress[model.id]).find((progress) => progress?.phase === 'init');
  if (downloading) {
    const done = downloading.loaded >= downloading.total * 0.999;
    return { state: 'loading', text: done ? 'Đang giải nén model…' : `Đang tải ${Math.round((downloading.loaded / downloading.total) * 100)}% · ${bytesToMiB(downloading.loaded)} / ${bytesToMiB(downloading.total)}` };
  }
  if (runtimeLoading) return { state: 'loading', text: 'Đang nạp runtime ONNX…' };
  if (initializing) return { state: 'loading', text: 'Đang khởi tạo model…' };
  if (loaded.length === models.length) return { state: 'ready', text: `Đã tải · ${bytesToMiB(lensTotalBytes(lens))}` };
  if (loaded.length > 0) return { state: 'partial', text: `${loaded.length}/${models.length} model đã tải · ${bytesToMiB(loaded.reduce((s, m) => s + m.bytes, 0))}` };
  return { state: 'idle', text: `${bytesToMiB(lensTotalBytes(lens))} · tải khi dùng` };
}

interface Props {
  lens: Lens;
  selected: boolean;
  runtime: RuntimeSnapshot;
  onClick: () => void;
}

export function LensCard({ lens, selected, runtime, onClick }: Props) {
  const status = modelStatus(lens, runtime);
  return (
    <button type="button" className={`lenscard${selected ? ' is-selected' : ''}`} style={{ '--accent': lens.accent } as CSSProperties} onClick={onClick} aria-pressed={selected}>
      <span className="lenscard__icon" aria-hidden="true">
        <Icon name={lens.icon} size={26} />
      </span>
      <span className="lenscard__body">
        <span className="lenscard__title">
          {lens.name}
          {lens.beta && <span className="badge">Beta</span>}
          <span className="badge badge--muted">{lens.version}</span>
        </span>
        <span className="lenscard__tagline">{lens.tagline}</span>
        <span className="lenscard__meta" data-state={status.state}>
          <span className="dot" aria-hidden="true" />
          {status.text}
        </span>
      </span>
    </button>
  );
}
