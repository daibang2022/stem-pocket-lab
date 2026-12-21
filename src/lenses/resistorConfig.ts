import type { ModelSpec } from '../core/lensTypes';

/**
 * Every assumption that `resistor_meta.json` leaves unspecified lives HERE, in one place.
 * Each value is exposed in the UI (debug keypoints, manual crop, manual band colours)
 * so it can be checked against real photos instead of being hidden.
 *
 * Conventions below were verified empirically by probing the shipped ONNX files
 * with synthetic renders (keypoint layout, colour index order, slot layout).
 */
export const KPTS_MODEL: ModelSpec = {
  id: 'resistor_kpts',
  file: 'resistorlens_v2/resistor_kpts.onnx',
  bytes: 12_538_281,
  input: [384, 384],
};

export const BANDS_MODEL: ModelSpec = {
  id: 'band_reader',
  file: 'resistorlens_v2/band_reader.onnx',
  bytes: 6_343_594,
  // [width, height] — a straightened strip of the resistor body
  input: [192, 64],
};

/** Keypoint order returned by resistor_kpts (normalized x, y). */
export const KEYPOINT_NAMES = ['Đầu vạch 1', 'Đầu dung sai', 'Giữa cạnh A', 'Giữa cạnh B'] as const;
export const KEYPOINT_COLORS = ['#ef4444', '#22c55e', '#3b82f6', '#ec4899'] as const;

/** Below this keypoint confidence the resistor counts as "not seen" and no reading is made. */
export const MIN_KEYPOINT_CONF = 0.5;
/** Below this colour probability the reading is flagged as uncertain. */
export const MIN_BAND_CONF = 0.6;
/** P(reversed) of the original crop above which the model suspects the photo is mirrored. */
export const REVERSED_THRESHOLD = 0.5;
/** Auto mode keeps the original crop unless the mirrored reading scores this much better. */
export const MIRROR_MARGIN = 0.15;

/** Body length : width used when the two edge keypoints are degenerate. */
export const FALLBACK_ASPECT = 3;

/** `is_reversed` output: index 1 is the "reversed" class (index 0 high = normal). */
export const REVERSED_LOGIT_INDEX = 1;

/**
 * Which of the 5 `bands` slots carry a colour. For a 4-band resistor slot 3 is
 * empty and reads as "silver/blank"; the model's own is_5band head is not
 * reliable enough to decide the band count, so the 4th digit slot is used instead.
 */
export const EMPTY_SLOT = 3;
export const TOLERANCE_SLOT = 4;
export const FOUR_BAND_SLOTS = [0, 1, 2, 4];
export const FIVE_BAND_SLOTS = [0, 1, 2, 3, 4];
/** Probability that slot 3 holds a digit colour, above which the resistor counts as 5-band. */
export const MIN_FIFTH_BAND_PROB = 0.5;
/** Class indices in `BAND_COLORS`: 0–9 are digit colours; gold/silver are never digits; black/white never tolerance. */
export const DIGIT_COLOR_COUNT = 10;
export const GOLD_INDEX = 10;
export const SILVER_INDEX = 11;
export const BLACK_INDEX = 0;
export const WHITE_INDEX = 9;

export interface BandColor {
  vi: string;
  hex: string;
  /** Significant digit (null for gold/silver). */
  digit: number | null;
  /** Multiplier in ohms. */
  multiplier: number | null;
  /** Tolerance in percent (null = not a tolerance colour). */
  tolerancePct: number | null;
}

/** `bands` class order: standard IEC 60062 colours, then gold, then silver. */
export const BAND_COLORS: BandColor[] = [
  { vi: 'Đen', hex: '#161616', digit: 0, multiplier: 1, tolerancePct: null },
  { vi: 'Nâu', hex: '#6b3f1e', digit: 1, multiplier: 10, tolerancePct: 1 },
  { vi: 'Đỏ', hex: '#c81e1e', digit: 2, multiplier: 100, tolerancePct: 2 },
  { vi: 'Cam', hex: '#f2790b', digit: 3, multiplier: 1_000, tolerancePct: null },
  { vi: 'Vàng', hex: '#e8c008', digit: 4, multiplier: 10_000, tolerancePct: null },
  { vi: 'Xanh lá', hex: '#2a8a3a', digit: 5, multiplier: 100_000, tolerancePct: 0.5 },
  { vi: 'Xanh dương', hex: '#1e4fbf', digit: 6, multiplier: 1_000_000, tolerancePct: 0.25 },
  { vi: 'Tím', hex: '#7a2bb8', digit: 7, multiplier: 10_000_000, tolerancePct: 0.1 },
  { vi: 'Xám', hex: '#8a8a8a', digit: 8, multiplier: 100_000_000, tolerancePct: 0.05 },
  { vi: 'Trắng', hex: '#f4f4f4', digit: 9, multiplier: 1_000_000_000, tolerancePct: null },
  { vi: 'Vàng kim', hex: '#c9a227', digit: null, multiplier: 0.1, tolerancePct: 5 },
  { vi: 'Bạc', hex: '#c0c4c8', digit: null, multiplier: 0.01, tolerancePct: 10 },
];
