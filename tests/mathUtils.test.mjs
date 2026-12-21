import './_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TAU,
  argmax,
  clamp,
  decimalsForSpan,
  formatNumber,
  isFiniteArray,
  sigmoid,
  snapToStep,
  softmax,
  softmaxRows,
  wrapPi,
} from '../src/core/mathUtils.ts';

test('clamp bounds and passes through the middle', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-1, 0, 10), 0);
  assert.equal(clamp(11, 0, 10), 10);
  assert.equal(clamp(0.4, 0.4, 3), 0.4);
  assert.equal(clamp(-0.5, 0, 1), 0);
});

test('sigmoid is 0.5 at 0 and saturates without NaN', () => {
  assert.equal(sigmoid(0), 0.5);
  assert.ok(Math.abs(sigmoid(2) - 0.8807970779778823) < 1e-12);
  assert.equal(sigmoid(1000), 1);
  assert.equal(sigmoid(-1000), 0);
  assert.equal(sigmoid(-710) > 0, true);
  assert.equal(sigmoid(-Infinity), 0);
  assert.equal(sigmoid(Infinity), 1);
});

test('wrapPi keeps angles in (-pi, pi]', () => {
  assert.equal(wrapPi(0), 0);
  assert.equal(wrapPi(Math.PI), Math.PI);
  assert.equal(wrapPi(-Math.PI), Math.PI);
  assert.equal(wrapPi(1e-16), 1e-16);
  assert.ok(Math.abs(wrapPi(TAU) - 0) < 1e-12);
  assert.ok(Math.abs(wrapPi(TAU + 0.1) - 0.1) < 1e-12);
  assert.ok(Math.abs(wrapPi(-TAU - 0.1) - -0.1) < 1e-12);
  assert.ok(Math.abs(wrapPi(3 * Math.PI) - Math.PI) < 1e-12);
  assert.ok(wrapPi(100) <= Math.PI && wrapPi(100) > -Math.PI);
  assert.ok(wrapPi(-100) <= Math.PI && wrapPi(-100) > -Math.PI);
});

test('softmax is stable and sums to 1', () => {
  const p = softmax([0, 0, 0]);
  assert.deepEqual(p.map((v) => Number(v.toFixed(6))), [0.333333, 0.333333, 0.333333]);
  const big = softmax([1000, 1000]);
  assert.ok(big.every(Number.isFinite));
  assert.ok(Math.abs(big[0] - 0.5) < 1e-12);
  const skewed = softmax([10, 0]);
  assert.ok(skewed[0] > 0.9999 && skewed[1] < 0.0001);
  assert.ok(Math.abs(skewed.reduce((a, b) => a + b, 0) - 1) < 1e-12);
});

test('softmax zeroes -Infinity and propagates NaN instead of masking corrupt logits', () => {
  const masked = softmax([-Infinity, 0]);
  assert.deepEqual(masked, [0, 1]);
  const broken = softmax([10, NaN]);
  assert.equal(broken.every(Number.isFinite), false);
});

test('argmax picks the first maximum and handles empty input', () => {
  assert.equal(argmax([1, 5, 3]), 1);
  assert.equal(argmax([2, 2, 1]), 0);
  assert.equal(argmax([-3, -1, -2]), 1);
  assert.equal(argmax([]), 0);
});

test('argmax skips NaN instead of letting a corrupt value at index 0 win', () => {
  assert.equal(argmax([NaN, 10, 20]), 2);
  assert.equal(argmax([10, NaN, 20]), 2);
  assert.equal(argmax([NaN, NaN]), 0);
  assert.equal(argmax([NaN]), 0);
  assert.equal(argmax([NaN, 5]), 1);
});

test('argmax handles -Infinity entries', () => {
  assert.equal(argmax([-Infinity, 0]), 1);
  assert.equal(argmax([0, -Infinity]), 0);
  assert.equal(argmax([-Infinity, -Infinity]), 0);
});

test('isFiniteArray rejects NaN and Infinity', () => {
  assert.equal(isFiniteArray([1, 2, 3]), true);
  assert.equal(isFiniteArray([]), true);
  assert.equal(isFiniteArray([1, NaN]), false);
  assert.equal(isFiniteArray([1, Infinity]), false);
  assert.equal(isFiniteArray([-Infinity]), false);
});

test('softmaxRows splits a flat logit matrix into rows', () => {
  const rows = softmaxRows([0, 0, 1, 3, 2, 2], 2);
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => r.length === 2));
  assert.ok(Math.abs(rows[0][0] - 0.5) < 1e-12);
  assert.ok(rows[1][0] < 0.3 && rows[1][1] > 0.7);
  assert.ok(Math.abs(rows[2][0] - 0.5) < 1e-12);
  assert.equal(softmaxRows([1, 2, 3], 2).length, 1); // trailing partial row is dropped
  assert.deepEqual(softmaxRows([], 12), []);
  assert.deepEqual(softmaxRows([1, 2, 3], 0), []);
  assert.deepEqual(softmaxRows([1, 2, 3], -1), []);
  assert.deepEqual(softmaxRows([1, 2], 1.5), []);
});

test('formatNumber uses the Vietnamese locale and drops trailing zeros', () => {
  assert.equal(formatNumber(1000, 0), '1.000');
  assert.equal(formatNumber(4.7, 2), '4,7');
  assert.equal(formatNumber(0.05, 2), '0,05');
  assert.equal(formatNumber(0, 2), '0');
  assert.equal(formatNumber(-2.5, 1), '-2,5');
});

test('decimalsForSpan scales with the span and guards bad input', () => {
  assert.equal(decimalsForSpan(10), 2);
  assert.equal(decimalsForSpan(1), 3);
  assert.equal(decimalsForSpan(0.1), 4);
  assert.equal(decimalsForSpan(100), 1);
  assert.equal(decimalsForSpan(10000), 0);
  assert.equal(decimalsForSpan(0), 2);
  assert.equal(decimalsForSpan(-5), 2);
  assert.equal(decimalsForSpan(NaN), 2);
  assert.equal(decimalsForSpan(Infinity), 2);
});

test('snapToStep rounds to the nearest multiple and ignores a bad step', () => {
  assert.equal(snapToStep(23.46, 0.02), 23.46);
  assert.equal(snapToStep(23.461, 0.02), 23.46);
  assert.equal(snapToStep(23.47, 0.02), 23.48); // 1173.5 → 1174 → 23.48
  assert.ok(Math.abs(snapToStep(7.53, 0.05) - 7.55) < 1e-9); // float noise is expected here
  assert.ok(Math.abs(snapToStep(9.556, 0.01) - 9.56) < 1e-9);
  assert.equal(snapToStep(5, 0), 5);
  assert.equal(snapToStep(5, -1), 5);
  assert.equal(snapToStep(10, Infinity), 10);
  assert.equal(snapToStep(1, Number.MIN_VALUE), 1);
});
