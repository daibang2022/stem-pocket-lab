import './_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BAND_COLORS,
  EMPTY_SLOT,
  FIVE_BAND_SLOTS,
  FOUR_BAND_SLOTS,
  GOLD_INDEX,
  MIN_BAND_CONF,
  MIN_FIFTH_BAND_PROB,
  SILVER_INDEX,
  TOLERANCE_SLOT,
} from '../src/lenses/resistorConfig.ts';
import {
  decodeBands,
  digitSlots,
  formatOhms,
  formatTolerance,
  isFiveBand,
  isReadingReliable,
  ohmsFromColors,
  pct,
} from '../src/lenses/resistorDecode.ts';

const BLACK = 0;
const BROWN = 1;
const RED = 2;
const ORANGE = 3;
const YELLOW = 4;
const GREEN = 5;
const BLUE = 6;
const VIOLET = 7;
const GREY = 8;
const WHITE = 9;

/** 5 slots × 12 colours; `winners` maps slot → colour index (1.0 prob), the rest stay 0. */
function probsWith(winners) {
  return Array.from({ length: 5 }, (_, slot) => {
    const row = new Array(12).fill(0);
    if (winners[slot] !== undefined) row[winners[slot]] = 1;
    return row;
  });
}

function rawWith(bandProbs) {
  return { kpts: [], conf: [], crop: null, mirrored: false, cropRect: null, is5Probs: [0.5, 0.5], reversedProb: 0, bandProbs, meta: { times: {}, runs: {} } };
}

const params = { orientation: 'auto', widthScale: 1, manual: null };

test('BAND_COLORS is the IEC 60062 table: 10 digits then gold and silver', () => {
  assert.equal(BAND_COLORS.length, 12);
  assert.deepEqual(BAND_COLORS.slice(0, 10).map((c) => c.digit), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(BAND_COLORS.slice(0, 10).map((c) => c.multiplier), [1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9]);
  assert.equal(BAND_COLORS[GOLD_INDEX].digit, null);
  assert.equal(BAND_COLORS[GOLD_INDEX].multiplier, 0.1);
  assert.equal(BAND_COLORS[GOLD_INDEX].tolerancePct, 5);
  assert.equal(BAND_COLORS[SILVER_INDEX].digit, null);
  assert.equal(BAND_COLORS[SILVER_INDEX].multiplier, 0.01);
  assert.equal(BAND_COLORS[SILVER_INDEX].tolerancePct, 10);
});

test('BAND_COLORS tolerance column matches the standard', () => {
  const tol = (i) => BAND_COLORS[i].tolerancePct;
  assert.equal(tol(BROWN), 1);
  assert.equal(tol(RED), 2);
  assert.equal(tol(GREEN), 0.5);
  assert.equal(tol(BLUE), 0.25);
  assert.equal(tol(VIOLET), 0.1);
  assert.equal(tol(GREY), 0.05);
  assert.equal(tol(BLACK), null);
  assert.equal(tol(ORANGE), null);
  assert.equal(tol(YELLOW), null);
  assert.equal(tol(WHITE), null);
});

test('ohmsFromColors: 4-band values', () => {
  assert.deepEqual(ohmsFromColors([BROWN, BLACK, RED, GOLD_INDEX]), { ohms: 1000, tolerancePct: 5 });
  assert.deepEqual(ohmsFromColors([RED, RED, BROWN, GOLD_INDEX]), { ohms: 220, tolerancePct: 5 });
  assert.deepEqual(ohmsFromColors([YELLOW, VIOLET, RED, SILVER_INDEX]), { ohms: 4700, tolerancePct: 10 });
  assert.deepEqual(ohmsFromColors([BROWN, GREEN, ORANGE, GOLD_INDEX]), { ohms: 15000, tolerancePct: 5 });
  assert.deepEqual(ohmsFromColors([ORANGE, ORANGE, YELLOW, GOLD_INDEX]), { ohms: 330000, tolerancePct: 5 });
  assert.deepEqual(ohmsFromColors([RED, RED, BLACK, GOLD_INDEX]), { ohms: 22, tolerancePct: 5 });
});

test('ohmsFromColors: gold and silver as the multiplier', () => {
  assert.deepEqual(ohmsFromColors([BROWN, BLACK, GOLD_INDEX, GOLD_INDEX]), { ohms: 1, tolerancePct: 5 });
  assert.deepEqual(ohmsFromColors([RED, RED, SILVER_INDEX, RED]), { ohms: 0.22, tolerancePct: 2 });
  assert.deepEqual(ohmsFromColors([BROWN, BLACK, SILVER_INDEX, GOLD_INDEX]), { ohms: 0.1, tolerancePct: 5 });
});

test('ohmsFromColors: 5-band values use three significant digits', () => {
  assert.deepEqual(ohmsFromColors([BROWN, BLACK, BLACK, BROWN, BROWN]), { ohms: 1000, tolerancePct: 1 });
  assert.deepEqual(ohmsFromColors([RED, RED, BLACK, BLACK, BROWN]), { ohms: 220, tolerancePct: 1 });
  assert.deepEqual(ohmsFromColors([YELLOW, VIOLET, BLACK, BROWN, BROWN]), { ohms: 4700, tolerancePct: 1 });
  assert.deepEqual(ohmsFromColors([BROWN, RED, BLACK, ORANGE, BROWN]), { ohms: 120000, tolerancePct: 1 });
  assert.deepEqual(ohmsFromColors([BROWN, BLACK, BLACK, BLACK, BROWN]), { ohms: 100, tolerancePct: 1 });
});

test('ohmsFromColors: zero-ohm and out-of-range cases', () => {
  assert.deepEqual(ohmsFromColors([BLACK, BLACK, BLACK, GOLD_INDEX]), { ohms: 0, tolerancePct: 5 });
  // Gold/silver are never significant digits.
  assert.deepEqual(ohmsFromColors([GOLD_INDEX, BLACK, RED, GOLD_INDEX]), { ohms: null, tolerancePct: 5 });
  // Too few colours to carry a multiplier.
  assert.deepEqual(ohmsFromColors([BROWN, BLACK]), { ohms: null, tolerancePct: null });
  assert.deepEqual(ohmsFromColors([]), { ohms: null, tolerancePct: null });
  // Unknown colour index.
  assert.deepEqual(ohmsFromColors([BROWN, BLACK, 99, GOLD_INDEX]), { ohms: null, tolerancePct: 5 });
});

test('ohmsFromColors: a missing tolerance colour reports null tolerance', () => {
  assert.deepEqual(ohmsFromColors([BROWN, BLACK, RED, ORANGE]), { ohms: 1000, tolerancePct: null });
  assert.deepEqual(ohmsFromColors([BROWN, BLACK, RED, WHITE]), { ohms: 1000, tolerancePct: null });
});

test('isFiveBand reads the 4th digit slot, not the model head', () => {
  assert.equal(isFiveBand(probsWith({ 0: BROWN, 1: BLACK, 2: RED, 4: GOLD_INDEX })), false);
  assert.equal(isFiveBand(probsWith({ 0: BROWN, 1: BLACK, 2: BLACK, 3: BROWN, 4: BROWN })), true);
  assert.equal(isFiveBand([]), false);
  // Slot 3 split 50/50 between a digit and silver: right at the threshold.
  const half = probsWith({});
  half[EMPTY_SLOT][BROWN] = MIN_FIFTH_BAND_PROB;
  half[EMPTY_SLOT][SILVER_INDEX] = 1 - MIN_FIFTH_BAND_PROB;
  assert.equal(isFiveBand(half), true);
  half[EMPTY_SLOT][BROWN] = MIN_FIFTH_BAND_PROB - 0.01;
  half[EMPTY_SLOT][SILVER_INDEX] = 1 - MIN_FIFTH_BAND_PROB + 0.01;
  assert.equal(isFiveBand(half), false);
});

test('digitSlots returns the slots that carry significant digits', () => {
  assert.deepEqual(digitSlots(probsWith({ 0: BROWN, 1: BLACK, 2: RED, 4: GOLD_INDEX })), [0, 1, 2]);
  assert.deepEqual(digitSlots(probsWith({ 0: BROWN, 1: BLACK, 2: BLACK, 3: BROWN, 4: BROWN })), [0, 1, 2, 3]);
});

test('decodeBands: 4-band model output', () => {
  const probs = probsWith({ 0: BROWN, 1: BLACK, 2: RED, 4: GOLD_INDEX });
  const decoded = decodeBands(rawWith(probs), params);
  assert.equal(decoded.is5, false);
  assert.equal(decoded.ohms, 1000);
  assert.equal(decoded.tolerancePct, 5);
  assert.deepEqual(decoded.bands.map((b) => b.index), [BROWN, BLACK, RED, GOLD_INDEX]);
  assert.equal(decoded.minProb, 1);
  assert.equal(decoded.bands.every((b) => b.manual === false), true);
});

test('decodeBands: 5-band model output', () => {
  const probs = probsWith({ 0: YELLOW, 1: VIOLET, 2: BLACK, 3: BROWN, 4: BROWN });
  const decoded = decodeBands(rawWith(probs), params);
  assert.equal(decoded.is5, true);
  assert.equal(decoded.ohms, 4700);
  assert.equal(decoded.tolerancePct, 1);
  assert.deepEqual(decoded.bands.map((b) => b.index), [YELLOW, VIOLET, BLACK, BROWN, BROWN]);
});

test('decodeBands: manual override wins and is marked manual', () => {
  const raw = rawWith(probsWith({ 0: BROWN, 1: BLACK, 2: RED, 4: GOLD_INDEX }));
  const decoded = decodeBands(raw, { ...params, manual: [RED, RED, BROWN, GOLD_INDEX] });
  assert.equal(decoded.ohms, 220);
  assert.equal(decoded.is5, false);
  assert.equal(decoded.minProb, 1);
  assert.equal(decoded.bands.every((b) => b.manual), true);
  // A 5-entry manual override switches to 5-band.
  const five = decodeBands(raw, { ...params, manual: [BROWN, BLACK, BLACK, BROWN, BROWN] });
  assert.equal(five.is5, true);
  assert.equal(five.ohms, 1000);
});

test('decodeBands: a manual list shorter than 4 is ignored', () => {
  const raw = rawWith(probsWith({ 0: BROWN, 1: BLACK, 2: RED, 4: GOLD_INDEX }));
  assert.equal(decodeBands(raw, { ...params, manual: [RED, RED, BROWN] }).ohms, 1000);
  assert.equal(decodeBands(raw, { ...params, manual: [] }).ohms, 1000);
});

test('decodeBands: empty model output yields no reading', () => {
  const decoded = decodeBands(rawWith([]), params);
  assert.equal(decoded.is5, false);
  assert.equal(decoded.ohms, null);
  assert.equal(decoded.minProb, 0);
  assert.deepEqual(decoded.bands, []);
});

test('decodeBands: a low-probability slot drives minProb down', () => {
  const probs = probsWith({ 0: BROWN, 1: BLACK, 2: RED, 4: GOLD_INDEX });
  probs[0] = new Array(12).fill(0.04);
  probs[0][BROWN] = 0.56;
  const decoded = decodeBands(rawWith(probs), params);
  assert.ok(Math.abs(decoded.minProb - 0.56) < 1e-12);
  assert.equal(decoded.ohms, 1000);
});

test('formatOhms picks the unit and keeps the significant digits', () => {
  assert.equal(formatOhms(1000, 2), '1 kΩ');
  assert.equal(formatOhms(4700, 2), '4,7 kΩ');
  assert.equal(formatOhms(4700, 3), '4,7 kΩ'); // trailing zeros are dropped by formatNumber
  assert.equal(formatOhms(220, 2), '220 Ω');
  assert.equal(formatOhms(1e6, 2), '1 MΩ');
  assert.equal(formatOhms(2.2e6, 2), '2,2 MΩ');
  assert.equal(formatOhms(0.1, 2), '0,1 Ω');
  assert.equal(formatOhms(0.005, 2), '5 mΩ');
  assert.equal(formatOhms(0, 2), '0 Ω');
  assert.equal(formatOhms(NaN, 2), '—');
  assert.equal(formatOhms(Infinity, 2), '—');
});

test('formatTolerance prints a percentage or a question mark', () => {
  assert.equal(formatTolerance(5), '±5%');
  assert.equal(formatTolerance(0.05), '±0,05%');
  assert.equal(formatTolerance(null), '± ?');
});

test('isReadingReliable requires detection, a value and confident colours', () => {
  const strong = { is5: false, bands: [{ index: BROWN, prob: 0.9, manual: false }], ohms: 1000, tolerancePct: 5, minProb: 0.9 };
  const weak = { ...strong, minProb: 0.5 };
  const manual = { ...weak, bands: [{ index: BROWN, prob: 0.1, manual: true }] };
  assert.equal(isReadingReliable(strong, true), true);
  assert.equal(isReadingReliable(weak, true), false);
  assert.equal(isReadingReliable(manual, true), true);
  assert.equal(isReadingReliable(strong, false), false);
  assert.equal(isReadingReliable({ ...strong, ohms: null }, true), false);
  assert.ok(MIN_BAND_CONF > 0.5);
});

test('pct rounds to whole percent', () => {
  assert.equal(pct(0.946), '95%');
  assert.equal(pct(0), '0%');
  assert.equal(pct(1), '100%');
});

test('slot tables stay consistent with the config', () => {
  assert.deepEqual(FOUR_BAND_SLOTS, [0, 1, 2, TOLERANCE_SLOT]);
  assert.deepEqual(FIVE_BAND_SLOTS, [0, 1, 2, 3, TOLERANCE_SLOT]);
  assert.equal(EMPTY_SLOT, 3);
});
