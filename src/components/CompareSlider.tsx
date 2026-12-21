import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { OverlaySpec } from '../core/lensTypes';
import { emptyOverlay } from '../core/lensTypes';
import { clamp } from '../core/mathUtils';
import { drawOverlay, fitContain } from '../overlay/overlayDraw';

interface Props {
  before: HTMLCanvasElement;
  after: HTMLCanvasElement;
  /** Debug layers drawn on the "before" side. */
  overlay: OverlaySpec;
  background: string;
  value: number;
  onChange: (value: number) => void;
}

/** Before/after comparison with a draggable divider; the right side shows the processed image. */
export function CompareSlider({ before, after, overlay, background, value, onChange }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const beforeRef = useRef<HTMLCanvasElement>(null);
  const afterRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const paint = (): void => {
      const cssW = host.clientWidth;
      const cssH = host.clientHeight;
      if (!cssW || !cssH) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2, 4096 / Math.max(cssW, cssH));
      const layers: Array<[HTMLCanvasElement | null, HTMLCanvasElement, OverlaySpec]> = [
        [beforeRef.current, before, overlay],
        [afterRef.current, after, emptyOverlay()],
      ];
      for (const [canvas, image, layer] of layers) {
        if (!canvas) continue;
        const width = Math.round(cssW * dpr);
        const height = Math.round(cssH * dpr);
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, cssW, cssH);
        drawOverlay(ctx, image, layer, { ...fitContain(cssW, cssH, image.width, image.height), unit: 1 });
      }
    };
    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(host);
    return () => observer.disconnect();
  }, [before, after, overlay, background]);

  const dragTo = (clientX: number): void => {
    const rect = hostRef.current?.getBoundingClientRect();
    if (rect) onChange(clamp((clientX - rect.left) / rect.width, 0.02, 0.98));
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    // Keep the drag on the divider: without this the event bubbles to ZoomPan and pans the image.
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragTo(event.clientX);
  };

  return (
    <div ref={hostRef} className="compare">
      <canvas ref={beforeRef} className="compare__layer" />
      <canvas ref={afterRef} className="compare__layer compare__layer--after" style={{ clipPath: `inset(0 ${((1 - value) * 100).toFixed(2)}% 0 0)` }} />
      <div className="compare__divider" style={{ left: `${value * 100}%` }} onPointerDown={onPointerDown} onPointerMove={(e) => e.buttons === 1 && dragTo(e.clientX)}>
        <span className="compare__handle" aria-hidden="true">
          ⇆
        </span>
      </div>
      <span className="compare__tag compare__tag--before">Trước</span>
      <span className="compare__tag compare__tag--after">Sau</span>
    </div>
  );
}
