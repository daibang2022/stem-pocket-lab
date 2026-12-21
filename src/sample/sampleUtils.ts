import { createCanvas, ctx2d } from '../core/imagePrep';

export interface Rng {
  next(): number;
  /** Integer in [min, max] (inclusive). */
  int(min: number, max: number): number;
}

/** Deterministic PRNG (mulberry32) so every sample image is reproducible. */
export function seeded(seed: number): Rng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (min, max) => min + Math.floor(next() * (max - min + 1)) };
}

export type Rgb = [number, number, number];

export const rgb = (c: Rgb, alpha = 1): string => `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;

export function shade(c: Rgb, factor: number): string {
  const channel = (v: number) => Math.min(255, Math.max(0, Math.round(v * factor)));
  return `rgb(${channel(c[0])},${channel(c[1])},${channel(c[2])})`;
}

export function newSample(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = createCanvas(width, height);
  return { canvas, ctx: ctx2d(canvas) };
}

/** Adds grain so flat vector drawings look a little more like photos. */
export function paintNoise(ctx: CanvasRenderingContext2D, width: number, height: number, amount: number, rng: Rng): void {
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (rng.next() + rng.next() + rng.next() - 1.5) * amount * 2;
    data[i] = Math.min(255, Math.max(0, data[i] + n));
    data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + n));
    data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + n));
  }
  ctx.putImageData(image, 0, 0);
}

/** Soft, out-of-focus laboratory backdrop (light grey with blurred glassware silhouettes). */
export function paintLabBackground(ctx: CanvasRenderingContext2D, width: number, height: number, rng: Rng): void {
  ctx.fillStyle = 'rgb(232,230,226)';
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  if ('filter' in ctx) ctx.filter = 'blur(9px)';
  for (let i = 0; i < 6; i++) {
    const w = rng.int(width >> 3, (width / 3) | 0);
    const h = rng.int(height >> 2, height >> 1);
    const x = rng.int(-20, width - 40);
    const y = rng.int(-10, height >> 1);
    const c = rng.int(150, 225);
    ctx.fillStyle = `rgb(${c},${c},${c + 4})`;
    roundRect(ctx, x, y, w, h, 18);
    ctx.fill();
  }
  ctx.restore();
  paintNoise(ctx, width, height, 3, rng);
}

/** Wood-grain backdrop for the resistor sample. */
export function paintWood(ctx: CanvasRenderingContext2D, width: number, height: number, rng: Rng): void {
  const phase = rng.next() * 6;
  const image = ctx.createImageData(width, height);
  const data = image.data;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const wave = Math.sin(x / 9 + phase);
      const n = (rng.next() + rng.next() - 1) * 12;
      const o = (y * width + x) * 4;
      data[o] = 168 + 18 * wave + n;
      data[o + 1] = 130 + 14 * wave + n;
      data[o + 2] = 90 + 10 * wave + n;
      data[o + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Vertical gradient mimicking light falling on a cylinder (used for the resistor body and bands). */
export function cylinderGradient(ctx: CanvasRenderingContext2D, y: number, height: number, color: Rgb): CanvasGradient {
  const g = ctx.createLinearGradient(0, y, 0, y + height);
  g.addColorStop(0, shade(color, 0.9));
  g.addColorStop(0.4, shade(color, 1.24));
  g.addColorStop(1, shade(color, 1.12));
  return g;
}

export const deg = (d: number): number => (d * Math.PI) / 180;
