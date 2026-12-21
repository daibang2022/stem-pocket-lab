import { useEffect, useRef } from 'react';
import type { OverlaySpec } from '../core/lensTypes';
import { createCanvas, ctx2d } from '../core/imagePrep';
import { drawOverlay, fitContain } from '../overlay/overlayDraw';

interface Props {
  image: HTMLCanvasElement;
  overlay: OverlaySpec;
  /** Letterbox colour behind the image. */
  background: string;
  label: string;
}

/** Image + overlay rendered at display resolution (labels stay crisp at any size). */
export function OverlayCanvas({ image, overlay, background, label }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;
    const paint = (): void => {
      const cssW = host.clientWidth;
      const cssH = host.clientHeight;
      if (!cssW || !cssH) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2, 4096 / Math.max(cssW, cssH));
      const width = Math.round(cssW * dpr);
      const height = Math.round(cssH * dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, cssW, cssH);
      drawOverlay(ctx, image, overlay, { ...fitContain(cssW, cssH, image.width, image.height), unit: 1 });
    };
    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(host);
    return () => observer.disconnect();
  }, [image, overlay, background, label]);

  return <canvas ref={canvasRef} className="overlay-canvas" role="img" aria-label={label} />;
}

/** Full-resolution copy (image + overlay) for "Xuất PNG". */
export function renderOverlayExport(image: HTMLCanvasElement, overlay: OverlaySpec, background: string): HTMLCanvasElement {
  const canvas = createCanvas(image.width, image.height);
  const ctx = ctx2d(canvas);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawOverlay(ctx, image, overlay, { x: 0, y: 0, width: canvas.width, height: canvas.height, unit: Math.max(1, canvas.width / 900), scale: 1 });
  return canvas;
}
