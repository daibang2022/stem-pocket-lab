import { useState, type CSSProperties } from 'react';
import type { OverlaySpec } from '../core/lensTypes';
import { emptyOverlay } from '../core/lensTypes';
import type { Runner } from '../hooks/useLensRunner';
import { ZoomPan } from './ZoomPan';
import { OverlayCanvas } from './OverlayCanvas';
import { CompareSlider } from './CompareSlider';
import { Spinner } from './ui';

export const STAGE_BACKGROUND = { light: '#dbe3ee', dark: '#0b1020' } as const;

interface Props {
  image: HTMLCanvasElement;
  overlay: OverlaySpec | null;
  /** Lens produces a before/after result (DocRectify). */
  compare: boolean;
  theme: 'light' | 'dark';
  status: Runner['status'];
  progressText: string | null;
  label: string;
}

/** The image viewer: pan/zoom canvas, optional before/after slider and the busy indicator. */
export function Stage({ image, overlay, compare, theme, status, progressText, label }: Props) {
  const [pos, setPos] = useState(0.5);
  const busy = status === 'loading' || status === 'running';
  const processed = compare ? (overlay?.processed ?? null) : null;
  const layer = overlay ?? emptyOverlay();
  const background = STAGE_BACKGROUND[theme];
  return (
    <div className="stage" style={{ '--ar': `${image.width} / ${image.height}`, '--arn': String(image.width / image.height) } as CSSProperties}>
      <div className="stage__view">
        <ZoomPan label={label}>
          {processed ? (
            <CompareSlider before={image} after={processed} overlay={layer} background={background} value={pos} onChange={setPos} />
          ) : (
            <OverlayCanvas image={image} overlay={layer} background={background} label={label} />
          )}
        </ZoomPan>
        {busy && (
          <div className="stage__busy" role="status" aria-live="polite">
            <Spinner />
            <span>{progressText ?? (status === 'loading' ? 'Đang tải model…' : 'Đang xử lý…')}</span>
          </div>
        )}
      </div>
      {processed && (
        <label className="stage__slider">
          <span>Trước ⇆ Sau</span>
          <input type="range" min="0" max="1" step="0.01" value={pos} onChange={(event) => setPos(Number(event.target.value))} />
        </label>
      )}
    </div>
  );
}
