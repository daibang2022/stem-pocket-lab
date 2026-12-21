import type { OverlayMeter } from '../core/lensTypes';
import type { DrawFrame } from './overlayDraw';

export const OVERLAY_INK = { outline: 'rgba(15,23,42,0.9)', pill: 'rgba(15,23,42,0.86)', text: '#ffffff' } as const;

export function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
  const n = Number.parseInt(full, 16);
  return Number.isNaN(n) ? [255, 255, 255] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Line with a dark halo so it stays visible on light and dark photos. */
export function strokeLine(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string, width: number, dashed: boolean): void {
  ctx.lineCap = 'round';
  ctx.setLineDash(dashed ? [width * 2.5, width * 2] : []);
  for (const [stroke, w] of [
    [OVERLAY_INK.outline, width + 2],
    [color, width],
  ] as Array<[string, number]>) {
    ctx.lineWidth = w;
    ctx.strokeStyle = stroke;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

export function circle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = Math.max(1, radius * 0.4);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.lineWidth = Math.max(1, radius * 0.18);
  ctx.strokeStyle = OVERLAY_INK.outline;
  ctx.stroke();
}

function pillPath(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number): void {
  const r = height / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

export interface LabelOptions {
  pill: string;
  /** 'right' = the pill flips to the left of its anchor when it would cross `edge`. */
  align?: 'left' | 'right';
  big?: boolean;
  /** Right boundary (canvas px) used for the flip decision. */
  edge?: number;
}

/** Rounded label with white text. Anchored at its bottom-left corner (x, y). */
export function labelPill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, unit: number, options: LabelOptions): void {
  const fontSize = (options.big ? 15 : 12) * unit;
  ctx.font = `${options.big ? '700' : '600'} ${fontSize}px system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;
  const padX = 8 * unit;
  const height = fontSize + 10 * unit;
  const width = ctx.measureText(text).width + padX * 2;
  const edge = options.edge ?? ctx.canvas.width;
  let left = x;
  if (options.align === 'right') left = x + width + 8 * unit > edge - 4 ? x - width - 8 * unit : x + 8 * unit;
  left = Math.max(4, Math.min(left, edge - width - 4));
  const top = Math.max(4, y - height - 6 * unit);
  pillPath(ctx, left, top, width, height);
  ctx.fillStyle = options.pill;
  ctx.fill();
  ctx.fillStyle = OVERLAY_INK.text;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, left + padX, top + height / 2 + unit);
}

/** Thin progress strip along the bottom edge (used by the vernier reading). */
export function drawMeter(ctx: CanvasRenderingContext2D, meter: OverlayMeter, frame: DrawFrame): void {
  const u = frame.unit;
  const x0 = frame.x + frame.width * 0.06;
  const x1 = frame.x + frame.width * 0.94;
  const y = frame.y + frame.height - 18 * u;
  const height = 6 * u;
  ctx.beginPath();
  ctx.roundRect(x0, y, x1 - x0, height, height / 2);
  ctx.fillStyle = 'rgba(15,23,42,0.55)';
  ctx.fill();
  const fillWidth = Math.max(0, Math.min(1, meter.fraction)) * (x1 - x0);
  if (fillWidth > 0) {
    ctx.beginPath();
    ctx.roundRect(x0, y, fillWidth, height, height / 2);
    ctx.fillStyle = meter.color;
    ctx.fill();
  }
  ctx.font = `600 ${11 * u}px system-ui, "Segoe UI", Roboto, Arial, sans-serif`;
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'right';
  ctx.lineWidth = 3 * u;
  ctx.strokeStyle = OVERLAY_INK.outline;
  ctx.strokeText(meter.label, x1, y - 3 * u);
  ctx.fillStyle = OVERLAY_INK.text;
  ctx.fillText(meter.label, x1, y - 3 * u);
}

/** Picture-in-picture in the bottom-right corner (e.g. the crop sent to a second model). */
export function drawInset(ctx: CanvasRenderingContext2D, inset: HTMLCanvasElement, frame: DrawFrame): void {
  const u = frame.unit;
  const width = Math.min(frame.width * 0.5, Math.max(120 * u, inset.width * 0.75 * u));
  const height = (width * inset.height) / inset.width;
  const margin = 12 * u;
  const x = frame.x + frame.width - width - margin;
  const y = Math.max(frame.y + 40 * u, frame.y + frame.height - height - margin);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 12 * u;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(x - 2 * u, y - 2 * u, width + 4 * u, height + 4 * u);
  ctx.restore();
  ctx.drawImage(inset, x, y, width, height);
  ctx.font = `600 ${11 * u}px system-ui, "Segoe UI", Roboto, Arial, sans-serif`;
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'right';
  ctx.lineWidth = 3 * u;
  ctx.strokeStyle = OVERLAY_INK.outline;
  const caption = frame.insetLabel ?? 'ảnh vào model';
  ctx.strokeText(caption, x + width, y - 4 * u);
  ctx.fillStyle = OVERLAY_INK.text;
  ctx.fillText(caption, x + width, y - 4 * u);
}
