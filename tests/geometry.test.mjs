import './_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { distance, fractionAlongSweep, pointsFromFlat, projectionFraction, toPixel, unwrapSweep } from '../src/core/geometry.ts';
import { TAU } from '../src/core/mathUtils.ts';

const near = (actual, expected, eps = 1e-9) => assert.ok(Math.abs(actual - expected) < eps, `${actual} != ${expected}`);

test('toPixel scales normalized coordinates', () => {
  assert.deepEqual(toPixel({ x: 0.5, y: 0.25 }, 640, 480), { x: 320, y: 120 });
  assert.deepEqual(toPixel({ x: 0, y: 1 }, 100, 200), { x: 0, y: 200 });
});

test('pointsFromFlat pairs values and ignores a trailing odd value', () => {
  assert.deepEqual(pointsFromFlat([0.1, 0.2, 0.3, 0.4]), [
    { x: 0.1, y: 0.2 },
    { x: 0.3, y: 0.4 },
  ]);
  assert.deepEqual(pointsFromFlat([1, 2, 3]), [{ x: 1, y: 2 }]);
  assert.deepEqual(pointsFromFlat([]), []);
});

test('distance is euclidean', () => {
  assert.equal(distance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
  assert.equal(distance({ x: 2, y: 2 }, { x: 2, y: 2 }), 0);
});

test('unwrapSweep takes the short way when the mid ticks agree', () => {
  // 0 -> 180 deg with a tick at 90 deg: a plain 180 deg sweep.
  near(unwrapSweep(0, Math.PI, [Math.PI / 2]), Math.PI);
  // 0 -> 90 deg with a tick at 45 deg.
  near(unwrapSweep(0, Math.PI / 2, [Math.PI / 4]), Math.PI / 2);
  // Negative direction.
  near(unwrapSweep(0, -Math.PI / 2, [-Math.PI / 4]), -Math.PI / 2);
});

test('unwrapSweep takes the long way when the mid ticks lie outside the short arc', () => {
  // 0 -> 300 deg: the short way is -60 deg, but the ticks at 100/200 deg are on the long arc.
  const sweep = unwrapSweep(0, (300 * Math.PI) / 180, [(100 * Math.PI) / 180, (200 * Math.PI) / 180]);
  near(sweep, (300 * Math.PI) / 180, 1e-9); // +300 deg, not the -60 deg short arc
  assert.ok(sweep > Math.PI);
});

test('unwrapSweep handles a zero-length sweep without NaN', () => {
  const sweep = unwrapSweep(1, 1, [1, 1]);
  assert.ok(Number.isFinite(sweep));
  assert.equal(sweep, 0);
});

test('fractionAlongSweep maps the needle onto the sweep and clamps', () => {
  const start = 0;
  const sweep = Math.PI; // 0 -> 180 deg
  near(fractionAlongSweep(start, sweep, 0).fraction, 0);
  near(fractionAlongSweep(start, sweep, Math.PI / 2).fraction, 0.5);
  near(fractionAlongSweep(start, sweep, Math.PI).fraction, 1);
  assert.equal(fractionAlongSweep(start, sweep, Math.PI / 2).outside, 0);
});

test('fractionAlongSweep reports a needle outside the scale and clamps the fraction', () => {
  const start = 0;
  const sweep = Math.PI / 2; // 0 -> 90 deg
  const past = fractionAlongSweep(start, sweep, Math.PI); // 180 deg, well past the end
  assert.equal(past.fraction, 1);
  assert.ok(past.outside > 0.03);
  const before = fractionAlongSweep(start, sweep, -Math.PI / 2); // -90 deg, before the start
  assert.equal(before.fraction, 0);
  assert.ok(before.outside > 0.03);
});

test('fractionAlongSweep handles a negative (clockwise) sweep', () => {
  const start = 0;
  const sweep = -Math.PI / 2; // 0 -> -90 deg
  near(fractionAlongSweep(start, sweep, -Math.PI / 4).fraction, 0.5);
  near(fractionAlongSweep(start, sweep, -Math.PI / 2).fraction, 1);
  near(fractionAlongSweep(start, sweep, 0).fraction, 0);
});

test('fractionAlongSweep wraps the needle angle across the -pi/pi seam', () => {
  // Sweep from 170 deg to 190 deg (i.e. -170 deg): the needle at -175 deg is inside.
  // wrapPi(needle - start) is +15 deg, which is the 190 deg end of the sweep, not the 175 deg point:
  // the function works on the wrapped delta, so it clamps to the nearest end of the arc.
  const start = (170 * Math.PI) / 180;
  const sweep = (20 * Math.PI) / 180;
  const needle = (-175 * Math.PI) / 180;
  const { fraction, outside } = fractionAlongSweep(start, sweep, needle);
  near(fraction, 0.75, 1e-9);
  assert.equal(outside, 0);
});

test('fractionAlongSweep returns the midpoint for a degenerate sweep', () => {
  assert.deepEqual(fractionAlongSweep(0, 0, 1), { fraction: 0.5, outside: 0 });
});

test('projectionFraction projects onto the segment and clamps', () => {
  const a = { x: 0, y: 0 };
  const b = { x: 10, y: 0 };
  near(projectionFraction(a, b, { x: 5, y: 0 }).fraction, 0.5);
  near(projectionFraction(a, b, { x: 5, y: 3 }).fraction, 0.5); // perpendicular distance ignored
  assert.equal(projectionFraction(a, b, { x: -5, y: 0 }).fraction, 0);
  assert.equal(projectionFraction(a, b, { x: -5, y: 0 }).outside, 0.5);
  assert.equal(projectionFraction(a, b, { x: 15, y: 0 }).fraction, 1);
  assert.equal(projectionFraction(a, b, { x: 15, y: 0 }).outside, 0.5);
});

test('projectionFraction guards a zero-length segment', () => {
  const r = projectionFraction({ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 5, y: 5 });
  assert.deepEqual(r, { fraction: 0.5, outside: 0 });
});
