import type { Vec2 } from '../core/lensTypes';
import { clamp } from '../core/mathUtils';
import { createCanvas, ctx2d, readImageData } from '../core/imagePrep';
import { normalizedGrid, upsampleCHW, warpCanvas } from '../core/resample';

export const DEWARP_GRID = 64;
export const CLEAN_GRID = 256;
/** docrectify_meta.json → gainRange. */
export const GAIN_RANGE: [number, number] = [0.4, 3];
/** Coordinates this close to the frame edge are float noise, not a real out-of-frame sample. */
export const UV_EPS = 1e-6;

export interface GainReport {
  /** Share of gain samples that were not finite (replaced by 1.0). */
  nanRatio: number;
  /** Extrema of the gains actually applied (clamped to GAIN_RANGE). */
  min: number;
  max: number;
  /** Extrema of the finite gains before clamping. */
  rawMin: number;
  rawMax: number;
  /** Share of finite gains that fell outside GAIN_RANGE and were clamped. */
  clippedRatio: number;
}

/** Width/height (px, in source scale) of the rectified document, estimated from the uv grid. */
export function estimateDocSize(uv: Float32Array, srcWidth: number, srcHeight: number): { width: number; height: number } {
  const n = DEWARP_GRID;
  const cells = n * n;
  const sx = Math.max(0, srcWidth - 1);
  const sy = Math.max(0, srcHeight - 1);
  const dist = (a: number, b: number): number => Math.hypot((uv[b] - uv[a]) * sx, (uv[cells + b] - uv[cells + a]) * sy);
  let dx = 0;
  let dy = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const i = r * n + c;
      if (c + 1 < n) dx += dist(i, i + 1); // horizontal neighbour arc length
      if (r + 1 < n) dy += dist(i, i + n); // vertical neighbour arc length
    }
  }
  const width = dx / n;
  const height = dy / n;
  // A degenerate or non-finite field still has to produce a usable canvas.
  const bothFinite = Number.isFinite(width) && Number.isFinite(height);
  const long = bothFinite ? Math.max(width, height, 1) : 1;
  const scale = clamp(long, 640, 1280) / long; // tiny documents are upscaled for readability
  const fit = (value: number): number => (bothFinite ? clamp(Math.round(value * scale), 64, 1280) : 640);
  return { width: fit(width), height: fit(height) };
}

/**
 * Snaps uv values within UV_EPS of the frame to exactly 0 or 1, in place.
 * A value like 1 + 1e-7 would otherwise sample one pixel past the source and turn
 * transparent; genuinely out-of-frame values and NaN are left alone.
 */
export function sanitizeUvField(field: Float32Array): Float32Array {
  for (let i = 0; i < field.length; i++) {
    const value = field[i];
    if (value < 0 && value >= -UV_EPS) field[i] = 0;
    else if (value > 1 && value <= 1 + UV_EPS) field[i] = 1;
  }
  return field;
}

/** Bilinearly upsamples the 64×64 `uv` field and samples the source image through it (inverse warp). */
export function warpDocument(image: HTMLCanvasElement, uv: Float32Array): HTMLCanvasElement {
  const size = estimateDocSize(uv, image.width, image.height);
  const pixels = size.width * size.height;
  const field = upsampleCHW(uv, DEWARP_GRID, DEWARP_GRID, 2, size.width, size.height);
  sanitizeUvField(field);
  const grid = normalizedGrid(field.subarray(0, pixels), field.subarray(pixels), size.width, size.height, image.width, image.height);
  const warped = warpCanvas(image, grid);
  const canvas = createCanvas(size.width, size.height);
  const ctx = ctx2d(canvas);
  ctx.fillStyle = '#ffffff'; // areas outside the photo become paper-white
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.drawImage(warped, 0, 0);
  return canvas;
}

/** Pure core of `applyGain`: multiplies RGBA pixels by the upsampled gain, in place. */
export function applyGainBuffer(rgba: Uint8ClampedArray, fullGain: Float32Array, pixels: number): GainReport {
  const lo = GAIN_RANGE[0];
  const hi = GAIN_RANGE[1];
  let bad = 0;
  let finite = 0;
  let clipped = 0;
  let min = Infinity;
  let max = -Infinity;
  let rawMin = Infinity;
  let rawMax = -Infinity;
  for (let i = 0; i < pixels; i++) {
    for (let c = 0; c < 3; c++) {
      let g = fullGain[c * pixels + i];
      if (Number.isFinite(g)) {
        finite += 1;
        if (g < rawMin) rawMin = g;
        if (g > rawMax) rawMax = g;
        if (g < lo || g > hi) clipped += 1;
        g = clamp(g, lo, hi); // the model's own trained range
        if (g < min) min = g;
        if (g > max) max = g;
      } else {
        g = 1;
        bad += 1;
      }
      const o = i * 4 + c;
      rgba[o] = Math.min(255, Math.max(0, rgba[o] * g));
    }
  }
  const total = pixels * 3;
  return {
    nanRatio: total ? bad / total : 1,
    min: bad === total ? NaN : min,
    max: bad === total ? NaN : max,
    rawMin: finite === 0 ? NaN : rawMin,
    rawMax: finite === 0 ? NaN : rawMax,
    clippedRatio: finite === 0 ? 0 : clipped / finite,
  };
}

/** Multiplies each RGB channel by the upsampled illumination gain. Non-finite gains are replaced by 1.0. */
export function applyGain(image: HTMLCanvasElement, gain: Float32Array): { canvas: HTMLCanvasElement; report: GainReport } {
  const { width, height } = image;
  const pixels = width * height;
  const full = upsampleCHW(gain, CLEAN_GRID, CLEAN_GRID, 3, width, height);
  const imageData = readImageData(image);
  const report = applyGainBuffer(imageData.data, full, pixels);
  const canvas = createCanvas(width, height);
  ctx2d(canvas).putImageData(imageData, 0, 0);
  return { canvas, report };
}

/** Document outline (TL → TR → BR → BL, px) as predicted by the corners of the uv grid. */
export function docCorners(uv: Float32Array, width: number, height: number): Vec2[] {
  const n = DEWARP_GRID;
  const at = (r: number, c: number): Vec2 => ({ x: uv[r * n + c] * width, y: uv[n * n + r * n + c] * height });
  return [at(0, 0), at(0, n - 1), at(n - 1, n - 1), at(n - 1, 0)];
}
