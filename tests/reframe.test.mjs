import './_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { boundingRegion, fromReframed } from '../src/core/reframe.ts';

test('boundingRegion returns the centre and half-size of the box around normalized points', () => {
  const region = boundingRegion([{ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 }], 400, 300);
  assert.equal(region.x, 200);
  assert.equal(region.y, 150);
  assert.equal(region.radius, 100);
});

test('boundingRegion takes the larger half-extent when the box is not square', () => {
  const region = boundingRegion([{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.3 }], 100, 100);
  assert.equal(region.x, 50);
  assert.equal(region.y, 20);
  assert.equal(region.radius, 40); // x half-extent 40 > y half-extent 10
});

test('boundingRegion of a single point has radius 0', () => {
  const region = boundingRegion([{ x: 0.5, y: 0.5 }], 200, 200);
  assert.equal(region.x, 100);
  assert.equal(region.y, 100);
  assert.equal(region.radius, 0);
});

test('fromReframed maps the centre of the padded view back to the region centre', () => {
  const view = { canvas: null, size: 200, scale: 1, ox: -50, oy: -50 };
  const image = { width: 100, height: 100 };
  // A point at the centre of the view (0.5, 0.5) sits at canvas (100, 100) → source (150, 150) → 1.5.
  assert.deepEqual(fromReframed({ x: 0.5, y: 0.5 }, view, image), { x: 1.5, y: 1.5 });
});

test('fromReframed maps the source origin correctly', () => {
  // Source origin sits at canvas (ox, oy) = (50, 50) in a 200 px view → normalized 0.25.
  const view = { canvas: null, size: 200, scale: 1, ox: 50, oy: 50 };
  const image = { width: 100, height: 100 };
  const origin = fromReframed({ x: 0.25, y: 0.25 }, view, image);
  assert.ok(Math.abs(origin.x) < 1e-12);
  assert.ok(Math.abs(origin.y) < 1e-12);
});

test('fromReframed round-trips a point through the view transform', () => {
  const view = { canvas: null, size: 300, scale: 0.5, ox: 20, oy: 40 };
  const image = { width: 400, height: 200 };
  // Source point (px) → view normalized → back to source normalized.
  const px = 123;
  const py = 77;
  const vx = (px * view.scale + view.ox) / view.size;
  const vy = (py * view.scale + view.oy) / view.size;
  const back = fromReframed({ x: vx, y: vy }, view, image);
  assert.ok(Math.abs(back.x - px / image.width) < 1e-12);
  assert.ok(Math.abs(back.y - py / image.height) < 1e-12);
});

test('fromReframed can return values outside 0..1 for points in the padding', () => {
  const view = { canvas: null, size: 100, scale: 1, ox: 0, oy: 0 };
  const image = { width: 50, height: 50 };
  const outside = fromReframed({ x: 0.99, y: 0.99 }, view, image);
  assert.ok(outside.x > 1);
  assert.ok(outside.y > 1);
});
