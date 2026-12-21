import type { Vec2 } from './lensTypes';
import { createCanvas, ctx2d, readImageData } from './imagePrep';

/** Dense inverse map: for each output pixel, where to sample in the source (pixels). */
export interface SampleGrid {
  width: number;
  height: number;
  x: Float32Array;
  y: Float32Array;
}

const isPosInt = (value: number): boolean => Number.isSafeInteger(value) && value > 0;
const isNonNegInt = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;

/** Bilinear inverse warp of `src`. Samples outside the source (or NaN) become transparent. */
export function resampleGrid(src: ImageData, grid: SampleGrid): ImageData {
  if (typeof Float16Array !== 'undefined' && src.data instanceof Float16Array) {
    throw new TypeError('resampleGrid chỉ nhận dữ liệu RGBA 8-bit (Uint8ClampedArray).');
  }
  const { width, height } = grid;
  if (!isPosInt(width) || !isPosInt(height)) throw new RangeError('resampleGrid: kích thước lưới không hợp lệ.');
  const pixels = width * height;
  if (grid.x.length !== pixels || grid.y.length !== pixels) throw new RangeError('resampleGrid: lưới không khớp kích thước.');
  const out = new ImageData(width, height);
  const d = out.data;
  const s = src.data;
  const w = src.width;
  const h = src.height;
  for (let i = 0, o = 0; i < pixels; i++, o += 4) {
    const fx = grid.x[i];
    const fy = grid.y[i];
    if (!(fx >= 0 && fy >= 0 && fx <= w - 1 && fy <= h - 1)) continue;
    const x0 = Math.max(0, Math.min(Math.max(0, w - 2), Math.floor(fx)));
    const y0 = Math.max(0, Math.min(Math.max(0, h - 2), Math.floor(fy)));
    const x1 = Math.min(w - 1, x0 + 1);
    const y1 = Math.min(h - 1, y0 + 1);
    const ax = fx - x0;
    const ay = fy - y0;
    const i00 = (y0 * w + x0) * 4;
    const i10 = (y0 * w + x1) * 4;
    const i01 = (y1 * w + x0) * 4;
    const i11 = (y1 * w + x1) * 4;
    const w00 = (1 - ax) * (1 - ay);
    const w10 = ax * (1 - ay);
    const w01 = (1 - ax) * ay;
    const w11 = ax * ay;
    const a00 = s[i00 + 3];
    const a10 = s[i10 + 3];
    const a01 = s[i01 + 3];
    const a11 = s[i11 + 3];
    if (a00 === 255 && a10 === 255 && a01 === 255 && a11 === 255) {
      // Fast path: fully opaque neighbourhood, plain bilinear on every channel.
      d[o] = s[i00] * w00 + s[i10] * w10 + s[i01] * w01 + s[i11] * w11;
      d[o + 1] = s[i00 + 1] * w00 + s[i10 + 1] * w10 + s[i01 + 1] * w01 + s[i11 + 1] * w11;
      d[o + 2] = s[i00 + 2] * w00 + s[i10 + 2] * w10 + s[i01 + 2] * w01 + s[i11 + 2] * w11;
      d[o + 3] = 255;
      continue;
    }
    // Premultiplied-alpha weighting: transparent neighbours must not drag colour in.
    const alphaSum = a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11;
    if (alphaSum <= 0) continue; // stays [0, 0, 0, 0]
    d[o] = (s[i00] * a00 * w00 + s[i10] * a10 * w10 + s[i01] * a01 * w01 + s[i11] * a11 * w11) / alphaSum;
    d[o + 1] = (s[i00 + 1] * a00 * w00 + s[i10 + 1] * a10 * w10 + s[i01 + 1] * a01 * w01 + s[i11 + 1] * a11 * w11) / alphaSum;
    d[o + 2] = (s[i00 + 2] * a00 * w00 + s[i10 + 2] * a10 * w10 + s[i01 + 2] * a01 * w01 + s[i11 + 2] * a11 * w11) / alphaSum;
    d[o + 3] = alphaSum;
  }
  return out;
}

/** Grid that maps a source quadrilateral (px, order: TL → TR → BR → BL) onto the whole output. */
export function quadGrid(corners: Vec2[], width: number, height: number): SampleGrid {
  const [tl, tr, br, bl] = corners;
  const x = new Float32Array(width * height);
  const y = new Float32Array(width * height);
  for (let j = 0; j < height; j++) {
    const v = height > 1 ? j / (height - 1) : 0;
    for (let i = 0; i < width; i++) {
      const u = width > 1 ? i / (width - 1) : 0;
      const topX = tl.x + (tr.x - tl.x) * u;
      const topY = tl.y + (tr.y - tl.y) * u;
      const botX = bl.x + (br.x - bl.x) * u;
      const botY = bl.y + (br.y - bl.y) * u;
      x[j * width + i] = topX + (botX - topX) * v;
      y[j * width + i] = topY + (botY - topY) * v;
    }
  }
  return { width, height, x, y };
}

/** Grid from normalized [0..1] coordinates (e.g. a dewarp `uv` field) scaled to a `w × h` source. */
export function normalizedGrid(u: Float32Array, v: Float32Array, cols: number, rows: number, srcW: number, srcH: number, scale = 1): SampleGrid {
  if (!isNonNegInt(cols) || !isNonNegInt(rows)) throw new RangeError('normalizedGrid: cols/rows không hợp lệ.');
  const pixels = cols * rows;
  if (u.length !== pixels || v.length !== pixels) throw new RangeError('normalizedGrid: u/v không khớp cols × rows.');
  const sx = Math.max(0, srcW - 1);
  const sy = Math.max(0, srcH - 1);
  const x = new Float32Array(pixels);
  const y = new Float32Array(pixels);
  for (let i = 0; i < pixels; i++) {
    x[i] = u[i] * sx * scale;
    y[i] = v[i] * sy * scale;
  }
  return { width: cols, height: rows, x, y };
}

/** Warps `source` through `grid` and returns a new canvas (transparent where the map leaves the source). */
export function warpCanvas(source: HTMLCanvasElement, grid: SampleGrid): HTMLCanvasElement {
  const canvas = createCanvas(grid.width, grid.height);
  ctx2d(canvas).putImageData(resampleGrid(readImageData(source), grid), 0, 0);
  return canvas;
}

const lerp = (a: number, b: number, t: number): number => (t === 0 ? a : t === 1 ? b : a * (1 - t) + b * t);

/** Bilinear upsampling of a CHW float tensor (channels kept separate) to `outW × outH`. */
export function upsampleCHW(src: Float32Array, srcW: number, srcH: number, channels: number, outW: number, outH: number): Float32Array {
  if (!isPosInt(srcW) || !isPosInt(srcH) || !isPosInt(channels) || !isPosInt(outW) || !isPosInt(outH)) {
    throw new RangeError('upsampleCHW: kích thước phải là số nguyên dương.');
  }
  if (src.length !== channels * srcW * srcH) throw new RangeError('upsampleCHW: độ dài tensor không khớp channels × srcW × srcH.');
  const out = new Float32Array(channels * outW * outH);
  const srcStride = srcW * srcH;
  const outStride = outW * outH;
  for (let y = 0; y < outH; y++) {
    const fy = outH > 1 ? (y / (outH - 1)) * (srcH - 1) : 0;
    const y0 = Math.max(0, Math.min(Math.max(0, srcH - 2), Math.floor(fy)));
    const y1 = Math.min(srcH - 1, y0 + 1);
    const ay = fy - y0;
    for (let x = 0; x < outW; x++) {
      const fx = outW > 1 ? (x / (outW - 1)) * (srcW - 1) : 0;
      const x0 = Math.max(0, Math.min(Math.max(0, srcW - 2), Math.floor(fx)));
      const x1 = Math.min(srcW - 1, x0 + 1);
      const ax = fx - x0;
      const i00 = y0 * srcW + x0;
      const i10 = y0 * srcW + x1;
      const i01 = y1 * srcW + x0;
      const i11 = y1 * srcW + x1;
      const o = y * outW + x;
      for (let c = 0; c < channels; c++) {
        const sb = c * srcStride;
        const ob = c * outStride;
        const top = lerp(src[sb + i00], src[sb + i10], ax);
        const bot = lerp(src[sb + i01], src[sb + i11], ax);
        out[ob + o] = lerp(top, bot, ay);
      }
    }
  }
  return out;
}

/** Bilinear upsample of a single-channel grid (e.g. 64×64 mask → output size). */
export function upsamplePlane(src: Float32Array, srcW: number, srcH: number, outW: number, outH: number): Float32Array {
  return upsampleCHW(src, srcW, srcH, 1, outW, outH);
}
