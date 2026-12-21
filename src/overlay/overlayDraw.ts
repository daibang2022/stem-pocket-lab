import type { OverlayArc, OverlayMask, OverlaySpec, OverlayGrid, Vec2 } from '../core/lensTypes';
import { createCanvas } from '../core/imagePrep';
import { circle, drawInset, drawMeter, hexToRgb, labelPill, OVERLAY_INK, strokeLine } from './overlayLabels';

export interface DrawFrame {
  /** Rectangle (canvas px) the image is drawn into. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Size of one "screen pixel" in canvas px (keeps lines/labels readable at any zoom/export size). */
  unit: number;
  /** Canvas px per source-image px. */
  scale: number;
  /** Caption for the picture-in-picture inset, when the overlay carries one. */
  insetLabel?: string;
}

/** Draws the image plus a declarative overlay into `frame`. */
export function drawOverlay(ctx: CanvasRenderingContext2D, image: CanvasImageSource, overlay: OverlaySpec, frame: DrawFrame): void {
  const { x: ox, y: oy, width: w, height: h, unit: u, scale } = frame;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, ox, oy, w, h);
  const X = (v: number): number => ox + v * w;
  const Y = (v: number): number => oy + v * h;

  for (const mask of overlay.masks) ctx.drawImage(maskCanvas(mask), ox, oy, w, h);
  if (overlay.grid) drawGrid(ctx, overlay.grid, X, Y, u);
  if (overlay.polygon) drawPolygon(ctx, overlay.polygon, X, Y, u);
  for (const arc of overlay.arcs) drawArc(ctx, arc, X, Y, scale, u);
  for (const segment of overlay.segments) {
    strokeLine(ctx, X(segment.from.x), Y(segment.from.y), X(segment.to.x), Y(segment.to.y), segment.color ?? '#ffffff', 3 * u, !!segment.dashed);
  }
  for (const [a, b] of overlay.lines) {
    const p = overlay.points[a];
    const q = overlay.points[b];
    if (p && q) strokeLine(ctx, X(p.x), Y(p.y), X(q.x), Y(q.y), p.color ?? '#ffffff', 4 * u, false);
  }
  overlay.points.forEach((point) => {
    const px = X(point.x);
    const py = Y(point.y);
    circle(ctx, px, py, 5.5 * u, point.color ?? '#ffffff');
    if (point.label) {
      const text = point.conf !== undefined && Number.isFinite(point.conf) ? `${point.label} · ${Math.round(point.conf * 100)}%` : point.label;
      labelPill(ctx, text, px, py - 8 * u, u, { pill: OVERLAY_INK.pill, align: 'right', edge: ox + w });
    }
  });
  for (const tag of overlay.tags) labelPill(ctx, tag.text, X(tag.x), Y(tag.y), u, { pill: tag.color ?? OVERLAY_INK.pill, big: true, align: 'left', edge: ox + w });
  if (overlay.meter) drawMeter(ctx, overlay.meter, frame);
  if (overlay.inset) drawInset(ctx, overlay.inset, { ...frame, insetLabel: overlay.insetLabel });
  ctx.restore();
}

/** "contain" fit of an image inside a box. */
export function fitContain(boxW: number, boxH: number, imgW: number, imgH: number): DrawFrame {
  const scale = Math.min(boxW / imgW, boxH / imgH);
  const width = imgW * scale;
  const height = imgH * scale;
  return { x: (boxW - width) / 2, y: (boxH - height) / 2, width, height, unit: 1, scale };
}

function maskCanvas(mask: OverlayMask): HTMLCanvasElement {
  const canvas = createCanvas(mask.width, mask.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const image = ctx.createImageData(mask.width, mask.height);
  const [r, g, b] = hexToRgb(mask.color);
  for (let i = 0; i < mask.data.length; i++) {
    const p = Math.min(1, Math.max(0, mask.data[i] || 0));
    if (p < 0.06) continue;
    image.data[i * 4] = r;
    image.data[i * 4 + 1] = g;
    image.data[i * 4 + 2] = b;
    image.data[i * 4 + 3] = Math.round(p * 255 * mask.alpha);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

type Project = (v: number) => number;

function drawGrid(ctx: CanvasRenderingContext2D, grid: OverlayGrid, X: Project, Y: Project, u: number): void {
  ctx.lineWidth = u;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  const step = 4;
  for (let r = 0; r < grid.rows; r += step) {
    ctx.beginPath();
    for (let c = 0; c < grid.cols; c += 2) {
      const i = r * grid.cols + c;
      if (c === 0) ctx.moveTo(X(grid.u[i]), Y(grid.v[i]));
      else ctx.lineTo(X(grid.u[i]), Y(grid.v[i]));
    }
    ctx.stroke();
  }
  for (let c = 0; c < grid.cols; c += step) {
    ctx.beginPath();
    for (let r = 0; r < grid.rows; r += 2) {
      const i = r * grid.cols + c;
      if (r === 0) ctx.moveTo(X(grid.u[i]), Y(grid.v[i]));
      else ctx.lineTo(X(grid.u[i]), Y(grid.v[i]));
    }
    ctx.stroke();
  }
}

function drawPolygon(ctx: CanvasRenderingContext2D, polygon: Vec2[], X: Project, Y: Project, u: number): void {
  ctx.beginPath();
  polygon.forEach((p, i) => (i === 0 ? ctx.moveTo(X(p.x), Y(p.y)) : ctx.lineTo(X(p.x), Y(p.y))));
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fill();
  ctx.setLineDash([6 * u, 4 * u]);
  ctx.lineWidth = 2 * u;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.strokeStyle = OVERLAY_INK.outline;
  ctx.lineWidth = u;
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawArc(ctx: CanvasRenderingContext2D, arc: OverlayArc, X: Project, Y: Project, scale: number, u: number): void {
  ctx.beginPath();
  ctx.arc(X(arc.center.x), Y(arc.center.y), Math.max(1, arc.radius * scale), arc.startAngle, arc.endAngle, arc.endAngle < arc.startAngle);
  ctx.lineCap = 'round';
  ctx.lineWidth = 5 * u;
  ctx.strokeStyle = OVERLAY_INK.outline;
  ctx.stroke();
  ctx.lineWidth = 3 * u;
  ctx.strokeStyle = arc.color ?? '#22d3ee';
  ctx.stroke();
}
