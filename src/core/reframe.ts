import type { Vec2 } from './lensTypes';
import { createCanvas, ctx2d, readImageData } from './imagePrep';

export interface ReframedView {
  canvas: HTMLCanvasElement;
  /** Side of the square view and where the source image's origin landed (canvas px), at `scale`. */
  size: number;
  scale: number;
  ox: number;
  oy: number;
}

/**
 * Both meter models score a subject far higher when it keeps some surroundings: a dial or a
 * tube that fills the frame — the usual close-up — reads as "not seen". This pads the image
 * around a region (filled with the image's border colour) so the region takes `fraction` of
 * the frame. Points of the padded view are mapped back with `fromReframed`.
 */
export function padAround(image: HTMLCanvasElement, region: { x: number; y: number; radius: number }, fraction: number, maxSide = 1280): ReframedView {
  const radius = Math.max(16, region.radius);
  const scale = Math.min(1, (maxSide * fraction) / radius);
  const size = Math.max(64, Math.round(radius / fraction / scale));
  const canvas = createCanvas(size, size);
  const ctx = ctx2d(canvas);
  ctx.fillStyle = borderColour(image);
  ctx.fillRect(0, 0, size, size);
  const ox = size / 2 - region.x * scale;
  const oy = size / 2 - region.y * scale;
  ctx.drawImage(image, ox, oy, image.width * scale, image.height * scale);
  return { canvas, size, scale, ox, oy };
}

/** Maps a normalized point of the padded view back into the source image's normalized space. */
export function fromReframed(point: Vec2, view: ReframedView, image: { width: number; height: number }): Vec2 {
  return {
    x: ((point.x * view.size - view.ox) / view.scale) / image.width,
    y: ((point.y * view.size - view.oy) / view.scale) / image.height,
  };
}

/** Centre + radius (px) of the smallest box around a few normalized points. */
export function boundingRegion(points: Vec2[], width: number, height: number): { x: number; y: number; radius: number } {
  const xs = points.map((p) => p.x * width);
  const ys = points.map((p) => p.y * height);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  return { x: cx, y: cy, radius: Math.max((Math.max(...xs) - Math.min(...xs)) / 2, (Math.max(...ys) - Math.min(...ys)) / 2) };
}

/** Mean colour of the image border — an unobtrusive fill for the padding. */
function borderColour(image: HTMLCanvasElement): string {
  const thumb = createCanvas(8, 8);
  ctx2d(thumb).drawImage(image, 0, 0, 8, 8);
  const data = readImageData(thumb).data;
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      if (x > 0 && x < 7 && y > 0 && y < 7) continue;
      const i = (y * 8 + x) * 4;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      n += 1;
    }
  }
  return `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`;
}
