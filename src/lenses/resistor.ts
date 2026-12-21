import type { DecodeContext, Lens, LensMode, LensResult, RunContext } from '../core/lensTypes';
import { emptyOverlay, makeResult } from '../core/lensTypes';
import { isFiniteArray, softmax, softmaxRows } from '../core/mathUtils';
import { pointsFromFlat, type Pt } from '../core/geometry';
import { inputTensor } from '../core/infer';
import { flipHorizontal } from '../core/imagePrep';
import { quadGrid, warpCanvas } from '../core/resample';
import { resistorSample } from '../sample/sampleResistor';
import { resistor5600Sample } from '../sample/resistorExtra';
import { BAND_COLORS, BANDS_MODEL, BLACK_INDEX, FALLBACK_ASPECT, GOLD_INDEX, KPTS_MODEL, KEYPOINT_COLORS, KEYPOINT_NAMES, MIRROR_MARGIN, MIN_BAND_CONF, MIN_KEYPOINT_CONF, REVERSED_LOGIT_INDEX, REVERSED_THRESHOLD, SILVER_INDEX, TOLERANCE_SLOT, WHITE_INDEX } from './resistorConfig';
import { decodeBands, digitSlots, formatOhms, formatTolerance, isReadingReliable, pct, type Orientation, type ResistorParams, type ResistorRaw } from './resistorDecode';

interface BodyRect {
  corners: Pt[];
  normalized: { x: number; y: number }[];
}

/** Oriented strip from the 4 keypoints: p0→p1 is the body axis, p2/p3 sit on the two long edges. */
function bodyRect(kpts: { x: number; y: number }[], width: number, height: number, widthScale: number): BodyRect | null {
  const [a, b, e1, e2] = kpts.map((p) => ({ x: p.x * width, y: p.y * height }));
  if (!a || !b || !e1 || !e2) return null;
  const ax = b.x - a.x;
  const ay = b.y - a.y;
  const length = Math.hypot(ax, ay);
  if (!(length > width * 0.02)) return null;
  const nx = -ay / length;
  const ny = ax / length;
  const d1 = (e1.x - a.x) * nx + (e1.y - a.y) * ny;
  const d2 = (e2.x - a.x) * nx + (e2.y - a.y) * ny;
  let lo = Math.min(d1, d2);
  let hi = Math.max(d1, d2);
  if (hi - lo < length * 0.15) {
    lo = -length / (2 * FALLBACK_ASPECT);
    hi = length / (2 * FALLBACK_ASPECT);
  }
  const mid = (lo + hi) / 2;
  const half = ((hi - lo) / 2) * widthScale;
  lo = mid - half;
  hi = mid + half;
  const at = (base: Pt, offset: number): Pt => ({ x: base.x + nx * offset, y: base.y + ny * offset });
  const corners = [at(a, lo), at(b, lo), at(b, hi), at(a, hi)]; // TL → TR → BR → BL of the strip
  return { corners, normalized: corners.map((c) => ({ x: c.x / width, y: c.y / height })) };
}

interface BandRead {
  is5: [number, number];
  reversed: number;
  probs: number[][];
  crop: HTMLCanvasElement;
  mirrored: boolean;
}

async function readBandProbs(ctx: RunContext, crop: HTMLCanvasElement) {
  const out = await ctx.runner.run(BANDS_MODEL, inputTensor(ctx, crop, BANDS_MODEL.input), ['is_5band', 'is_reversed', 'bands']);
  return { is5: softmax(out[0]) as [number, number], reversed: softmax(out[1])[REVERSED_LOGIT_INDEX] ?? 0, probs: softmaxRows(out[2], 12) };
}

/**
 * How much a reading looks like a real colour code: confident colours, no
 * gold/silver among the digits (they are never digits) and a usable tolerance band.
 */
function readingScore(probs: number[][]): number {
  const digits = digitSlots(probs);
  const slots = [...digits, TOLERANCE_SLOT];
  if (slots.some((slot) => !probs[slot])) return 0;
  const top = (slot: number): number => Math.max(...probs[slot]);
  const notDigits = digits.reduce((sum, slot) => sum + (probs[slot][GOLD_INDEX] ?? 0) + (probs[slot][SILVER_INDEX] ?? 0), 0);
  const tolerance = probs[TOLERANCE_SLOT];
  const mean = slots.reduce((sum, slot) => sum + top(slot), 0) / slots.length;
  return mean - 2 * notDigits - (tolerance[BLACK_INDEX] ?? 0) - (tolerance[WHITE_INDEX] ?? 0);
}

/** Reads the strip; in auto mode both the strip and its mirror are read and the more plausible reading wins. */
async function readBands(ctx: RunContext, crop: HTMLCanvasElement, orientation: Orientation): Promise<BandRead> {
  const straight = await readBandProbs(ctx, crop);
  if (orientation === 'normal') return { ...straight, crop, mirrored: false };
  const mirrored = flipHorizontal(crop);
  const turned = await readBandProbs(ctx, mirrored);
  // The model's "reversed" flag is a hint, not a verdict: it is followed only when the
  // mirrored colour layout is no worse; otherwise the strip is mirrored only for a clearly
  // better layout (gold/silver among the digits is the usual tell of a wrong reading order).
  // `reversed` keeps reporting the original strip: the model's suspicion about the photo itself.
  const suspicious = straight.reversed >= REVERSED_THRESHOLD;
  const gain = readingScore(turned.probs) - readingScore(straight.probs);
  if (orientation === 'reversed' || (suspicious && gain >= 0) || gain >= MIRROR_MARGIN) return { ...turned, reversed: straight.reversed, crop: mirrored, mirrored: true };
  return { ...straight, crop, mirrored: false };
}

async function run(ctx: RunContext, params: ResistorParams): Promise<ResistorRaw> {
  const out = await ctx.runner.run(KPTS_MODEL, inputTensor(ctx, ctx.image, KPTS_MODEL.input), ['keypoints', 'conf']);
  const kpts = pointsFromFlat(out[0]);
  const conf = Array.from(out[1]);
  const empty: ResistorRaw = { kpts, conf, crop: null, mirrored: false, cropRect: null, is5Probs: [0.5, 0.5], reversedProb: 0, bandProbs: [], meta: ctx.runner.snapshot() };
  const rect = isFiniteArray(out[0]) ? bodyRect(kpts, ctx.image.width, ctx.image.height, params.widthScale) : null;
  const seen = rect && isFiniteArray(conf) && conf.length === 4 && Math.min(...conf) >= MIN_KEYPOINT_CONF;
  if (!rect || !seen) return empty;
  const strip = warpCanvas(ctx.image, quadGrid(rect.corners, BANDS_MODEL.input[0], BANDS_MODEL.input[1]));
  const bands = await readBands(ctx, strip, params.orientation);
  return { kpts, conf, crop: bands.crop, mirrored: bands.mirrored, cropRect: rect.normalized, is5Probs: bands.is5, reversedProb: bands.reversed, bandProbs: bands.probs, meta: ctx.runner.snapshot() };
}

function decode(raw: ResistorRaw, params: ResistorParams, dctx: DecodeContext): LensResult<ResistorRaw> {
  const overlay = emptyOverlay();
  const warnings: string[] = [];
  const rows: { label: string; value: string }[] = [];
  const kmin = raw.conf.length ? Math.min(...raw.conf) : 0;
  const valid = isFiniteArray(raw.conf) && raw.kpts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  // Keypoints are a debug layer; the crop outline + strip preview are always visible.
  if (dctx.debug) raw.kpts.forEach((p, i) => overlay.points.push({ ...p, label: KEYPOINT_NAMES[i], conf: raw.conf[i], color: KEYPOINT_COLORS[i] }));
  if (raw.cropRect) overlay.polygon = raw.cropRect;
  overlay.inset = raw.crop;
  overlay.insetLabel = 'dải vạch → model';

  const detected = valid && !!raw.crop;
  const decoded = detected ? decodeBands(raw, params) : null;
  if (!valid) warnings.push('Model trả về toạ độ không hợp lệ. Hãy thử lại với ảnh khác.');
  else if (!detected) warnings.push('Không nhìn thấy rõ điện trở trong ảnh. Hãy chụp gần hơn, lấy nét rõ thân và các vạch màu.');

  let display = 'Chưa đọc được';
  if (decoded) {
    const names = decoded.bands.map((b) => BAND_COLORS[b.index].vi).join(' · ');
    rows.push({ label: 'Vạch màu', value: `${decoded.is5 ? 5 : 4} vạch: ${names}` });
    if (!decoded.bands.every((b) => b.manual)) rows.push({ label: 'Xác suất màu thấp nhất', value: pct(decoded.minProb) });
    if (raw.mirrored) rows.push({ label: 'Chiều đọc', value: 'Đọc trên dải crop lật gương (mã màu hợp lệ hơn)' });
    else if (raw.reversedProb >= REVERSED_THRESHOLD) rows.push({ label: 'Chiều đọc', value: 'Model nghi ngờ ảnh bị đảo ngược — đã thử cả hai chiều' });
    if (decoded.ohms === null) {
      display = 'Không giải mã được';
      warnings.push('Không giải mã được trị số từ các vạch này. Hãy chỉnh màu vạch thủ công.');
    } else {
      display = `${formatOhms(decoded.ohms, decoded.is5 ? 3 : 2)} ${formatTolerance(decoded.tolerancePct)}`;
      if (decoded.minProb < MIN_BAND_CONF) warnings.push('Màu vạch nhận diện chưa chắc chắn. Hãy kiểm tra và chỉnh thủ công nếu kết quả sai.');
    }
  }
  overlay.tags.push({ x: 0.02, y: 0.04, text: display, color: detected && decoded?.ohms !== null ? '#16a34a' : '#dc2626' });
  rows.push({ label: 'Độ tin cậy keypoint', value: raw.conf.map(pct).join(' · ') });
  const reliable = !!decoded && isReadingReliable(decoded, detected);
  return makeResult(raw, raw.meta, {
    value: decoded?.ohms ?? null,
    unit: 'Ω',
    display,
    detail: detected ? `Đọc từ ${decoded?.is5 ? 5 : 4} vạch màu` : 'Chưa xác định được điện trở',
    confidence: detected ? kmin * (decoded?.minProb ?? 0) : kmin,
    reliable,
    warnings,
    overlay,
    rows,
    copyText: `STEM Pocket Lab · Điện trở: ${display}`,
  });
}

const bandsMode: LensMode<ResistorParams, ResistorRaw> = {
  id: 'bands',
  name: 'Đọc vạch màu',
  hint: 'Chụp thẳng thân điện trở, các vạch màu nằm ngang và lấy nét rõ.',
  model: KPTS_MODEL,
  extraModels: [BANDS_MODEL],
  defaultParams: { orientation: 'auto', widthScale: 1, manual: null },
  inferKeys: ['orientation', 'widthScale'],
  run,
  decode,
  sample: resistorSample,
  extraSamples: [resistor5600Sample],
};

export const resistorLens: Lens = {
  id: 'resistor',
  name: 'Điện trở',
  tagline: 'Đọc trị số & dung sai từ vạch màu',
  description: 'Tìm 4 keypoint trên thân điện trở, cắt thẳng dải vạch rồi đọc màu từng vạch theo chuẩn IEC 60062.',
  version: 'v2',
  accent: '#f59e0b',
  icon: 'resistor',
  modes: [bandsMode],
};
