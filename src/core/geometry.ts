import type { Vec2 } from './lensTypes';
import { TAU, wrapPi } from './mathUtils';

export interface Pt {
  x: number;
  y: number;
}

/** Scales normalized keypoints to pixel coordinates. */
export const toPixel = (p: Vec2, width: number, height: number): Pt => ({ x: p.x * width, y: p.y * height });

/** [n, 2] flat output → n normalized points. */
export function pointsFromFlat(flat: ArrayLike<number>): Vec2[] {
  const points: Vec2[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) points.push({ x: flat[i], y: flat[i + 1] });
  return points;
}

export const distance = (a: Pt, b: Pt): number => Math.hypot(b.x - a.x, b.y - a.y);

/** Signed sweep (radians) from `start` to `end` that passes through the intermediate tick angles. */
export function unwrapSweep(start: number, end: number, mids: number[]): number {
  const short = wrapPi(end - start);
  let alongShort = 0;
  let against = 0;
  for (const mid of mids) {
    const t = short === 0 ? 0.5 : wrapPi(mid - start) / short;
    if (t > 0.05 && t < 0.95) alongShort += 1;
    else against += 1;
  }
  if (alongShort >= against) return short;
  return short - Math.sign(short || 1) * TAU; // the long way round (sweep > 180°)
}

/**
 * Where the needle sits along the sweep [0..1]. The angle is first mapped to
 * the nearest turn; the raw (unclamped) value is returned too so callers can
 * warn when the needle points outside the scale.
 */
export function fractionAlongSweep(start: number, sweep: number, needle: number): { fraction: number; outside: number } {
  if (sweep === 0) return { fraction: 0.5, outside: 0 };
  const lo = Math.min(0, sweep);
  const hi = Math.max(0, sweep);
  const base = wrapPi(needle - start);
  let best = base;
  for (const candidate of [base + TAU, base - TAU]) {
    if (gap(candidate, lo, hi) < gap(best, lo, hi)) best = candidate;
  }
  return { fraction: Math.min(hi, Math.max(lo, best)) / sweep, outside: gap(best, lo, hi) };
}

function gap(value: number, lo: number, hi: number): number {
  return value < lo ? lo - value : value > hi ? value - hi : 0;
}

/** Projection of `p` onto the segment a→b as a 0..1 fraction (clamped). */
export function projectionFraction(a: Pt, b: Pt, p: Pt): { fraction: number; outside: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq < 1e-9) return { fraction: 0.5, outside: 0 };
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq;
  return { fraction: Math.min(1, Math.max(0, t)), outside: Math.max(0, -t, t - 1) };
}
