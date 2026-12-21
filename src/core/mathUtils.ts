export const TAU = Math.PI * 2;

export const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

export const sigmoid = (logit: number): number => {
  if (logit >= 0) return 1 / (1 + Math.exp(-logit));
  const e = Math.exp(logit);
  return e / (1 + e);
};

/** Wraps an angle (radians) into (-π, π]. */
export const wrapPi = (angle: number): number => {
  if (angle > -Math.PI && angle <= Math.PI) return angle;
  let a = angle % TAU;
  if (a > Math.PI) a -= TAU;
  if (a <= -Math.PI) a += TAU;
  return a;
};

/** Stable softmax over a 1-D logit vector. Preserves NaN so callers detect corrupt outputs. */
export function softmax(logits: ArrayLike<number>): number[] {
  const max = maxOf(logits);
  const exps = Array.from(logits, (v) => Math.exp(v - max));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

function maxOf(values: ArrayLike<number>): number {
  let max = -Infinity;
  for (let i = 0; i < values.length; i++) max = Math.max(max, values[i]);
  return max;
}

/**
 * Index of the largest value. NaN entries are skipped so a corrupt value at index 0
 * cannot win by default; an all-NaN (or empty) input still returns 0.
 */
export const argmax = (values: ArrayLike<number>): number => {
  let best = -1;
  let bestValue = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (Number.isNaN(value)) continue;
    if (best < 0 || value > bestValue) {
      best = i;
      bestValue = value;
    }
  }
  return best < 0 ? 0 : best;
};

export const isFiniteArray = (values: ArrayLike<number>): boolean => {
  for (let i = 0; i < values.length; i++) if (!Number.isFinite(values[i])) return false;
  return true;
};

/** Reads a [rows, cols] logit matrix (row-major) and returns per-row softmax. */
export function softmaxRows(flat: ArrayLike<number>, cols: number): number[][] {
  if (!Number.isSafeInteger(cols) || cols <= 0) return [];
  const rows: number[][] = [];
  for (let r = 0; r * cols + cols <= flat.length; r++) {
    const row: number[] = [];
    for (let c = 0; c < cols; c++) row.push(flat[r * cols + c]);
    rows.push(softmax(row));
  }
  return rows;
}

const viNumber = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 20 });

/** Formats a number for people (Vietnamese locale, fixed decimals, no trailing zeros). */
export function formatNumber(value: number, digits = 2): string {
  return viNumber.format(Number(value.toFixed(digits)));
}

/** Decimals worth showing for a value inside a range of `span` (bigger range → fewer decimals). */
export function decimalsForSpan(span: number): number {
  if (!(span > 0) || !Number.isFinite(span)) return 2;
  return clamp(3 - Math.floor(Math.log10(span)), 0, 4);
}

/** Rounds to the nearest multiple of `step` (e.g. a caliper's resolution). */
export function snapToStep(value: number, step: number): number {
  if (!Number.isFinite(step) || step <= 0) return value;
  const units = value / step;
  if (!Number.isFinite(units)) return value;
  const snapped = Math.round(units) * step;
  return Number.isFinite(snapped) ? snapped : value;
}
