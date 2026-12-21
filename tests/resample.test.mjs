import './_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizedGrid, quadGrid, resampleGrid, upsampleCHW, upsamplePlane } from '../src/core/resample.ts';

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

const near = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) < eps, `${actual} != ${expected}`);

test('quadGrid maps the four corners to the output corners', () => {
  const corners = [
    { x: 10, y: 20 }, // TL
    { x: 110, y: 30 }, // TR
    { x: 120, y: 220 }, // BR
    { x: 5, y: 210 }, // BL
  ];
  const grid = quadGrid(corners, 3, 3);
  assert.equal(grid.width, 3);
  assert.equal(grid.height, 3);
  assert.equal(grid.x.length, 9);
  // top-left output pixel → TL corner
  assert.equal(grid.x[0], 10);
  assert.equal(grid.y[0], 20);
  // top-right output pixel → TR corner
  assert.equal(grid.x[2], 110);
  assert.equal(grid.y[2], 30);
  // bottom-left output pixel → BL corner
  assert.equal(grid.x[6], 5);
  assert.equal(grid.y[6], 210);
  // bottom-right output pixel → BR corner
  assert.equal(grid.x[8], 120);
  assert.equal(grid.y[8], 220);
});

test('quadGrid interpolates the centre of the quad', () => {
  const corners = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ];
  const grid = quadGrid(corners, 3, 3);
  assert.equal(grid.x[4], 5);
  assert.equal(grid.y[4], 5);
});

test('quadGrid handles a 1×1 output without dividing by zero', () => {
  const corners = [
    { x: 4, y: 8 },
    { x: 4, y: 8 },
    { x: 4, y: 8 },
    { x: 4, y: 8 },
  ];
  const grid = quadGrid(corners, 1, 1);
  assert.equal(grid.x[0], 4);
  assert.equal(grid.y[0], 8);
});

test('normalizedGrid scales normalized coordinates to source pixels', () => {
  const u = new Float32Array([0, 0.5, 1]);
  const v = new Float32Array([0, 0.5, 1]);
  const grid = normalizedGrid(u, v, 3, 1, 101, 201);
  assert.equal(grid.width, 3);
  assert.equal(grid.height, 1);
  assert.equal(grid.x[0], 0);
  assert.equal(grid.x[1], 50);
  assert.equal(grid.x[2], 100);
  assert.equal(grid.y[0], 0);
  assert.equal(grid.y[1], 100);
  assert.equal(grid.y[2], 200);
});

test('normalizedGrid honours the optional scale factor', () => {
  const grid = normalizedGrid(new Float32Array([1]), new Float32Array([1]), 1, 1, 101, 201, 0.5);
  assert.equal(grid.x[0], 50);
  assert.equal(grid.y[0], 100);
});

test('upsampleCHW reproduces a constant plane exactly', () => {
  const src = new Float32Array(4).fill(0.25);
  const out = upsampleCHW(src, 2, 2, 1, 3, 3);
  assert.equal(out.length, 9);
  assert.ok(out.every((v) => Math.abs(v - 0.25) < 1e-6));
});

test('upsampleCHW keeps channels separate when upscaling across different strides', () => {
  const src = new Float32Array([1, 1, 1, 1, 2, 2, 2, 2]); // 2 channels of 2×2
  const out = upsampleCHW(src, 2, 2, 2, 4, 3); // 12 px/channel !== 4 px/channel
  assert.equal(out.length, 24);
  assert.deepEqual(Array.from(out.subarray(0, 12)), new Array(12).fill(1));
  assert.deepEqual(Array.from(out.subarray(12, 24)), new Array(12).fill(2));
});

test('upsampleCHW interpolates a linear ramp', () => {
  // 2×1 source [0, 1] → 3×1 output should be [0, 0.5, 1].
  const out = upsampleCHW(new Float32Array([0, 1]), 2, 1, 1, 3, 1);
  near(out[0], 0);
  near(out[1], 0.5);
  near(out[2], 1);
});

test('upsampleCHW handles a 1×1 source and a 1×1 output', () => {
  const out = upsampleCHW(new Float32Array([7]), 1, 1, 1, 2, 2);
  assert.deepEqual(Array.from(out), [7, 7, 7, 7]);
  const same = upsampleCHW(new Float32Array([3]), 1, 1, 1, 1, 1);
  assert.deepEqual(Array.from(same), [3]);
});

test('upsampleCHW does not let zero-weight NaN neighbors corrupt valid samples', () => {
  const out = upsampleCHW(new Float32Array([1, NaN, 3, 4]), 2, 2, 1, 2, 2);
  assert.equal(out[0], 1);
  assert.ok(Number.isNaN(out[1]));
  assert.equal(out[2], 3);
  assert.equal(out[3], 4);
});

test('upsamplePlane is the single-channel case of upsampleCHW', () => {
  const src = new Float32Array([0, 1, 1, 0]);
  assert.deepEqual(Array.from(upsamplePlane(src, 2, 2, 2, 2)), Array.from(upsampleCHW(src, 2, 2, 1, 2, 2)));
});

test('resampleGrid interpolates bilinearly, skips NaN/out-of-bounds, and handles 1×1 source', () => {
  const src = new ShimImageData(new Uint8ClampedArray([10, 20, 30, 255, 30, 40, 50, 255]), 2, 1);
  const grid = { width: 3, height: 1, x: new Float32Array([0.5, -0.1, NaN]), y: new Float32Array([0, 0, 0]) };
  const out = resampleGrid(src, grid);
  assert.deepEqual(Array.from(out.data.subarray(0, 4)), [20, 30, 40, 255]);
  assert.deepEqual(Array.from(out.data.subarray(4, 8)), [0, 0, 0, 0]);
  assert.deepEqual(Array.from(out.data.subarray(8, 12)), [0, 0, 0, 0]);

  const tiny = new ShimImageData(new Uint8ClampedArray([9, 8, 7, 255]), 1, 1);
  const tinyOut = resampleGrid(tiny, { width: 1, height: 1, x: new Float32Array([0]), y: new Float32Array([0]) });
  assert.deepEqual(Array.from(tinyOut.data), [9, 8, 7, 255]);
});

test('resampleGrid does not bleed colour from a transparent neighbour (premultiplied alpha)', () => {
  // Left pixel: transparent blue. Right pixel: opaque red. Halfway between them the colour
  // must stay red, not drift toward blue.
  const src = new ShimImageData(new Uint8ClampedArray([0, 0, 255, 0, 255, 0, 0, 255]), 2, 1);
  const out = resampleGrid(src, { width: 1, height: 1, x: new Float32Array([0.5]), y: new Float32Array([0]) });
  assert.equal(out.data[0], 255);
  assert.equal(out.data[1], 0);
  assert.equal(out.data[2], 0);
  assert.equal(out.data[3], 128); // alpha averaged 0 and 255
});

test('resampleGrid stays transparent when every neighbour is transparent', () => {
  const src = new ShimImageData(new Uint8ClampedArray([0, 0, 255, 0, 0, 0, 255, 0]), 2, 1);
  const out = resampleGrid(src, { width: 1, height: 1, x: new Float32Array([0.5]), y: new Float32Array([0]) });
  assert.deepEqual(Array.from(out.data), [0, 0, 0, 0]);
});

test('resampleGrid keeps the opaque fast path exact', () => {
  const src = new ShimImageData(new Uint8ClampedArray([10, 20, 30, 255, 30, 40, 50, 255]), 2, 1);
  const out = resampleGrid(src, { width: 1, height: 1, x: new Float32Array([0.5]), y: new Float32Array([0]) });
  assert.deepEqual(Array.from(out.data), [20, 30, 40, 255]);
});

test('resampleGrid rejects a grid whose x/y length does not match width × height', () => {
  const src = new ShimImageData(new Uint8ClampedArray([0, 0, 0, 255]), 1, 1);
  assert.throws(() => resampleGrid(src, { width: 2, height: 2, x: new Float32Array(3), y: new Float32Array(4) }), RangeError);
  assert.throws(() => resampleGrid(src, { width: 2, height: 2, x: new Float32Array(4), y: new Float32Array(3) }), RangeError);
  assert.throws(() => resampleGrid(src, { width: -1, height: 1, x: new Float32Array(0), y: new Float32Array(0) }), RangeError);
  assert.throws(() => resampleGrid(src, { width: 0, height: 1, x: new Float32Array(0), y: new Float32Array(0) }), RangeError);
  assert.throws(() => resampleGrid(src, { width: 1, height: 0, x: new Float32Array(0), y: new Float32Array(0) }), RangeError);
  assert.throws(() => resampleGrid(src, { width: 1.5, height: 1, x: new Float32Array(0), y: new Float32Array(0) }), RangeError);
});

test('resampleGrid rejects Float16Array image buffers with TypeError', () => {
  const hadFloat16 = typeof globalThis.Float16Array !== 'undefined';
  const TargetFloat16 = hadFloat16 ? globalThis.Float16Array : class FakeFloat16Array extends Uint16Array {};
  if (!hadFloat16) globalThis.Float16Array = TargetFloat16;
  try {
    const f16Src = { width: 1, height: 1, data: new TargetFloat16(4) };
    const grid = { width: 1, height: 1, x: new Float32Array([0]), y: new Float32Array([0]) };
    assert.throws(() => resampleGrid(f16Src, grid), TypeError);
  } finally {
    if (!hadFloat16) delete globalThis.Float16Array;
  }
});

test('normalizedGrid rejects malformed shapes', () => {
  assert.throws(() => normalizedGrid(new Float32Array(2), new Float32Array(2), 3, 1, 10, 10), RangeError);
  assert.throws(() => normalizedGrid(new Float32Array(3), new Float32Array(2), 3, 1, 10, 10), RangeError);
  assert.throws(() => normalizedGrid(new Float32Array(0), new Float32Array(0), -1, 1, 10, 10), RangeError);
  assert.throws(() => normalizedGrid(new Float32Array(0), new Float32Array(0), 1, 1.5, 10, 10), RangeError);
});

test('normalizedGrid clamps a 0-pixel source instead of scaling by -1', () => {
  const grid = normalizedGrid(new Float32Array([1]), new Float32Array([1]), 1, 1, 0, 0);
  assert.equal(grid.x[0], 0);
  assert.equal(grid.y[0], 0);
});

test('upsampleCHW rejects invalid dimensions and a mismatched tensor length', () => {
  assert.throws(() => upsampleCHW(new Float32Array(4), 2, 2, 1, 0, 3), RangeError);
  assert.throws(() => upsampleCHW(new Float32Array(4), 2, 2, 1, 3, -1), RangeError);
  assert.throws(() => upsampleCHW(new Float32Array(4), 2, 2, 1, 1.5, 3), RangeError);
  assert.throws(() => upsampleCHW(new Float32Array(3), 2, 2, 1, 3, 3), RangeError);
  assert.throws(() => upsampleCHW(new Float32Array(4), 2, 2, 2, 3, 3), RangeError);
  assert.throws(() => upsampleCHW(new Float32Array(4), 0, 2, 1, 3, 3), RangeError);
});
