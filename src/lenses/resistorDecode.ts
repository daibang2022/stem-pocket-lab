import { argmax, formatNumber } from '../core/mathUtils';
import { BAND_COLORS, DIGIT_COLOR_COUNT, EMPTY_SLOT, FIVE_BAND_SLOTS, FOUR_BAND_SLOTS, MIN_BAND_CONF, MIN_FIFTH_BAND_PROB } from './resistorConfig';

export type Orientation = 'auto' | 'normal' | 'reversed';

export interface ResistorParams {
  /** How the body strip is oriented before reading bands. */
  orientation: Orientation;
  /** Width of the strip relative to the keypoints (1 = as detected). */
  widthScale: number;
  /** Hand-picked colour indices (4 or 5 entries) overriding the model. */
  manual: number[] | null;
}

export interface ResistorRaw {
  kpts: { x: number; y: number }[];
  conf: number[];
  /** Strip actually sent to band_reader (mirrored when that reading scored better). */
  crop: HTMLCanvasElement | null;
  /** Whether the reading came from the mirrored strip. */
  mirrored: boolean;
  /** Normalized strip corners TL → TR → BR → BL. */
  cropRect: { x: number; y: number }[] | null;
  /** The model's is_5band head, kept for transparency (the band count itself comes from the slot colours). */
  is5Probs: [number, number];
  /** P(reversed) of the original (un-mirrored) strip. */
  reversedProb: number;
  /** 5 slots × 12 colours (softmax). */
  bandProbs: number[][];
  meta: { times: Record<string, number>; runs: Record<string, number> };
}

export interface BandReading {
  index: number;
  prob: number;
  manual: boolean;
}

export interface BandsDecoded {
  is5: boolean;
  bands: BandReading[];
  ohms: number | null;
  tolerancePct: number | null;
  minProb: number;
}

export const pct = (value: number): string => `${Math.round(value * 100)}%`;

/** 5-band when the 4th digit slot holds a digit colour rather than "blank" (silver class). */
export function isFiveBand(probs: number[][]): boolean {
  const slot = probs[EMPTY_SLOT];
  if (!slot) return false;
  let digits = 0;
  for (let color = 0; color < DIGIT_COLOR_COUNT; color++) digits += slot[color] ?? 0;
  return digits >= MIN_FIFTH_BAND_PROB;
}

/** Slots that carry significant digits for the given reading (3 or 2 of them). */
export function digitSlots(probs: number[][]): number[] {
  return isFiveBand(probs) ? [0, 1, 2, 3] : [0, 1, 2];
}

/** Picks the colour of each band: manual override if given, otherwise the model's most likely class per slot. */
export function decodeBands(raw: ResistorRaw, params: ResistorParams): BandsDecoded {
  const manual = params.manual && params.manual.length >= 4 ? params.manual : null;
  if (manual) {
    const bands = manual.map((index) => ({ index, prob: 1, manual: true }));
    return { is5: manual.length >= 5, bands, ...ohmsFromColors(manual), minProb: 1 };
  }
  const is5 = isFiveBand(raw.bandProbs);
  const bands = (is5 ? FIVE_BAND_SLOTS : FOUR_BAND_SLOTS)
    .filter((slot) => raw.bandProbs[slot])
    .map((slot) => {
      const probs = raw.bandProbs[slot];
      const index = argmax(probs);
      return { index, prob: probs[index] ?? 0, manual: false };
    });
  const minProb = bands.length ? Math.min(...bands.map((b) => b.prob)) : 0;
  return { is5, bands, ...ohmsFromColors(bands.map((b) => b.index)), minProb };
}

/** IEC 60062: 4-band = d1 d2 × multiplier + tolerance, 5-band = d1 d2 d3 × multiplier + tolerance. */
export function ohmsFromColors(colors: number[]): { ohms: number | null; tolerancePct: number | null } {
  const digitCount = colors.length >= 5 ? 3 : 2;
  const digitValues = colors.slice(0, digitCount).map((color) => BAND_COLORS[color]?.digit);
  const multiplier = BAND_COLORS[colors[digitCount] ?? -1]?.multiplier;
  const tolerancePct = BAND_COLORS[colors[digitCount + 1] ?? -1]?.tolerancePct ?? null;
  const validDigits = digitValues.length === digitCount && digitValues.every((d) => d !== null && d !== undefined);
  if (!validDigits || multiplier === null || multiplier === undefined) return { ohms: null, tolerancePct };
  const significantValue = digitValues.reduce((acc, digit) => acc * 10 + (digit ?? 0), 0);
  return { ohms: significantValue * multiplier, tolerancePct };
}

/** "4,7 kΩ" — rounded to the significant digits the bands provide (trailing zeros are dropped). */
export function formatOhms(ohms: number, significantDigits: number): string {
  if (!Number.isFinite(ohms)) return '—';
  if (ohms === 0) return '0 Ω';
  if (ohms >= 1e6) return `${significant(ohms / 1e6, significantDigits)} MΩ`;
  if (ohms >= 1e3) return `${significant(ohms / 1e3, significantDigits)} kΩ`;
  if (ohms < 0.01) return `${significant(ohms * 1000, significantDigits)} mΩ`;
  return `${significant(ohms, significantDigits)} Ω`;
}

function significant(value: number, digits: number): string {
  return formatNumber(Number(value.toPrecision(digits)), 6);
}

export function formatTolerance(tolerancePct: number | null): string {
  return tolerancePct === null ? '± ?' : `±${formatNumber(tolerancePct, 2)}%`;
}

export const isReadingReliable = (decoded: BandsDecoded, detected: boolean): boolean =>
  detected && decoded.ohms !== null && (decoded.bands.every((b) => b.manual) || decoded.minProb >= MIN_BAND_CONF);
