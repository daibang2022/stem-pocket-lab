import './_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CLEAN_GRID, DEWARP_GRID, GAIN_RANGE, UV_EPS, applyGainBuffer, docCorners, estimateDocSize, sanitizeUvField } from '../src/lenses/docrectifyWarp.ts';
import { normalizedGrid, resampleGrid } from '../src/core/resample.ts';

class ShimImageData {
  constructor(dataOrWidth, widthOrHeight, maybeHeight) {
    if (typeof dataOrWidth === 'number') {
      this.width = dataOrWidth;
      this.height = widthOrHeight;
      this.data = new Uint8ClampedArray(this.width * this.height * 4);
    } else {
      this.data = dataOrWidth;
      this.width = widthOrHeight;
      this.height = maybeHeight;
    }
  }
}
globalThis.ImageData ??= ShimImageData;

const N = DEWARP_GRID;
const CELLS = N * N;

/** A uv field where u = col/(N-1) and v = row/(N-1): the identity document. */
function identityUv() {
  const uv = new Float32Array(2 * CELLS);
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = r * N + c;
      uv[i] = c / (N - 1);
      uv[CELLS + i] = r / (N - 1);
    }
  }
  return uv;
}

test('constants match docrectify_meta.json', () => {
  assert.equal(DEWARP_GRID, 64);
  assert.equal(CLEAN_GRID, 256);
  assert.deepEqual(GAIN_RANGE, [0.4, 3]);
});

test('estimateDocSize of an identity field on a 512×512 photo is upscaled to the 640 px floor', () => {
  // The raw span is 511 px, but anything under 640 is upscaled for readability.
  const { width, height } = estimateDocSize(identityUv(), 512, 512);
  assert.equal(width, 640);
  assert.equal(height, 640);
});

test('estimateDocSize scales a half-size document up to the 640 px floor', () => {
  // u spans 0..0.5, v spans 0..0.5 → a 256×256 document, upscaled to 640.
  const uv = identityUv();
  for (let i = 0; i < 2 * CELLS; i++) uv[i] *= 0.5;
  const { width, height } = estimateDocSize(uv, 512, 512);
  assert.equal(width, 640);
  assert.equal(height, 640);
});

test('estimateDocSize keeps a rectangular mid-range document at its own size', () => {
  // A full-frame page on a 1000×800 photo: 999×799 span, strictly inside [640, 1280].
  const { width, height } = estimateDocSize(identityUv(), 1000, 800);
  assert.equal(width, 999);
  assert.equal(height, 799);
});

test('estimateDocSize caps oversized documents at 1280', () => {
  const { width, height } = estimateDocSize(identityUv(), 2000, 2000);
  assert.equal(width, 1280);
  assert.equal(height, 1280);
});

test('estimateDocSize uses absolute values, so a flipped field still measures', () => {
  const uv = identityUv();
  for (let i = 0; i < 2 * CELLS; i++) uv[i] = 1 - uv[i]; // u and v run backwards
  const { width, height } = estimateDocSize(uv, 512, 512);
  assert.equal(width, 640);
  assert.equal(height, 640);
});

test('estimateDocSize measures a 90-degree rotated document without collapsing', () => {
  const uv = new Float32Array(2 * CELLS);
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = r * N + c;
      uv[i] = r / (N - 1);
      uv[CELLS + i] = 1 - c / (N - 1);
    }
  }
  const { width, height } = estimateDocSize(uv, 1201, 801);
  assert.equal(width, 800);
  assert.equal(height, 1200);
});

test('estimateDocSize survives a NaN field (both channels or one channel) without returning NaN', () => {
  const allNan = new Float32Array(2 * CELLS).fill(NaN);
  assert.deepEqual(estimateDocSize(allNan, 512, 512), { width: 640, height: 640 });
  const halfNan = identityUv();
  halfNan[0] = NaN; // corrupts u while v stays finite
  assert.deepEqual(estimateDocSize(halfNan, 512, 512), { width: 640, height: 640 });
});

test('estimateDocSize survives a constant field (zero area)', () => {
  const uv = new Float32Array(2 * CELLS).fill(0.5);
  const { width, height } = estimateDocSize(uv, 512, 512);
  assert.ok(width >= 64 && width <= 1280);
  assert.ok(height >= 64 && height <= 1280);
  assert.ok(Number.isFinite(width) && Number.isFinite(height));
});

test('docCorners returns TL → TR → BR → BL in pixel coordinates', () => {
  const corners = docCorners(identityUv(), 512, 512);
  assert.equal(corners.length, 4);
  assert.deepEqual(corners[0], { x: 0, y: 0 });
  assert.deepEqual(corners[1], { x: 512, y: 0 });
  assert.deepEqual(corners[2], { x: 512, y: 512 });
  assert.deepEqual(corners[3], { x: 0, y: 512 });
});

test('docCorners follows a non-identity field', () => {
  const uv = new Float32Array(2 * CELLS);
  // Only the four corners matter; fill the rest with the same values so the loop is harmless.
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = r * N + c;
      uv[i] = c === 0 ? 0.1 : 0.9;
      uv[CELLS + i] = r === 0 ? 0.2 : 0.8;
    }
  }
  const corners = docCorners(uv, 100, 200);
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-4, `${actual} != ${expected}`);
  near(corners[0].x, 10);
  near(corners[0].y, 40);
  near(corners[1].x, 90);
  near(corners[1].y, 40);
  near(corners[2].x, 90);
  near(corners[2].y, 160);
  near(corners[3].x, 10);
  near(corners[3].y, 160);
});

test('UV_EPS is 1e-6 and sanitizeUvField snaps float noise to the frame edges', () => {
  assert.equal(UV_EPS, 1e-6);
  const field = new Float32Array([1 + 1e-7, -1e-7, 0.5, 0, 1]);
  sanitizeUvField(field);
  assert.deepEqual(Array.from(field), [1, 0, 0.5, 0, 1]);
});

test('sanitizeUvField leaves genuinely out-of-frame values and NaN alone', () => {
  const field = new Float32Array([1.5, -0.5, NaN, 1 + 1e-3, -1e-3]);
  sanitizeUvField(field);
  assert.equal(field[0], 1.5);
  assert.equal(field[1], -0.5);
  assert.ok(Number.isNaN(field[2]));
  assert.ok(Math.abs(field[3] - (1 + 1e-3)) < 1e-6);
  assert.ok(Math.abs(field[4] - -1e-3) < 1e-6);
});

test('sanitizeUvField snaps exactly at the epsilon boundary', () => {
  const field = new Float32Array([1 + UV_EPS, 1 + UV_EPS * 2, -UV_EPS, -UV_EPS * 2]);
  sanitizeUvField(field);
  assert.equal(field[0], 1);
  assert.ok(Math.abs(field[1] - (1 + UV_EPS * 2)) < 1e-6);
  assert.equal(field[2], 0);
  assert.ok(Math.abs(field[3] - -UV_EPS * 2) < 1e-6);
});

test('an unsanitized 1 + 1e-7 uv samples past the source and turns transparent', () => {
  const src = new ShimImageData(new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]), 2, 1);
  const raw = normalizedGrid(new Float32Array([1 + 1e-7]), new Float32Array([0]), 1, 1, 2, 1);
  assert.ok(raw.x[0] > 1, 'x should land past the last pixel');
  assert.deepEqual(Array.from(resampleGrid(src, raw).data), [0, 0, 0, 0]);
});

test('sanitizeUvField makes 1 + 1e-7 hit the rightmost pixel instead of transparent', () => {
  const src = new ShimImageData(new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]), 2, 1);
  const field = sanitizeUvField(new Float32Array([1 + 1e-7]));
  const grid = normalizedGrid(field, new Float32Array([0]), 1, 1, 2, 1);
  assert.equal(grid.x[0], 1);
  assert.deepEqual(Array.from(resampleGrid(src, grid).data), [0, 255, 0, 255]);
});

test('applyGainBuffer multiplies RGB, clamps to GAIN_RANGE and reports raw extrema', () => {
  const rgba = new Uint8ClampedArray([100, 100, 100, 255, 100, 100, 100, 255]);
  // CHW: channel 0 = [2, 10], channel 1 = [2, 10], channel 2 = [2, 10] (2 pixels × 3 channels)
  const gain = new Float32Array([2, 10, 2, 10, 2, 10]);
  const report = applyGainBuffer(rgba, gain, 2);
  assert.deepEqual(Array.from(rgba.subarray(0, 4)), [200, 200, 200, 255]);
  assert.deepEqual(Array.from(rgba.subarray(4, 8)), [255, 255, 255, 255]); // 100 × 3 clamped, then 255
  assert.equal(report.min, 2);
  assert.equal(report.max, 3);
  assert.equal(report.rawMin, 2);
  assert.equal(report.rawMax, 10);
  assert.equal(report.clippedRatio, 0.5);
  assert.equal(report.nanRatio, 0);
});

test('applyGainBuffer replaces non-finite gains with 1.0 and counts them', () => {
  const rgba = new Uint8ClampedArray([100, 100, 100, 255, 100, 100, 100, 255]);
  const gain = new Float32Array([NaN, 1, 1, 1, 1, 1]);
  const report = applyGainBuffer(rgba, gain, 2);
  assert.equal(rgba[0], 100);
  assert.equal(report.nanRatio, 1 / 6);
  assert.equal(report.min, 1);
  assert.equal(report.max, 1);
  assert.equal(report.clippedRatio, 0);
});

test('applyGainBuffer reports NaN extrema when every gain is non-finite', () => {
  const rgba = new Uint8ClampedArray([100, 100, 100, 255]);
  const report = applyGainBuffer(rgba, new Float32Array([NaN, NaN, NaN]), 1);
  assert.equal(report.nanRatio, 1);
  assert.ok(Number.isNaN(report.min));
  assert.ok(Number.isNaN(report.max));
  assert.ok(Number.isNaN(report.rawMin));
  assert.ok(Number.isNaN(report.rawMax));
  assert.equal(report.clippedRatio, 0);
  assert.equal(rgba[0], 100);
});

test('applyGainBuffer clamps a below-range gain up to GAIN_RANGE[0]', () => {
  const rgba = new Uint8ClampedArray([100, 100, 100, 255]);
  const report = applyGainBuffer(rgba, new Float32Array([0.1, 0.1, 0.1]), 1);
  assert.equal(report.min, 0.4);
  assert.ok(Math.abs(report.rawMin - 0.1) < 1e-6);
  assert.equal(report.clippedRatio, 1);
  assert.equal(rgba[0], 40);
});
