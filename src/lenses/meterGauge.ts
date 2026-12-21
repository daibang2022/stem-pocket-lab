import type { DecodeContext, LensMode, LensResult, ModelSpec, RunContext, RunMeta, Vec2 } from '../core/lensTypes';
import { emptyOverlay, makeResult } from '../core/lensTypes';
import { argmax, decimalsForSpan, formatNumber, softmax } from '../core/mathUtils';
import { distance, fractionAlongSweep, projectionFraction, toPixel, unwrapSweep } from '../core/geometry';
import { inputTensor } from '../core/infer';
import { boundingRegion, fromReframed, padAround } from '../core/reframe';
import { gaugeSample } from '../sample/sampleGauge';
import { temperatureGaugeSample } from '../sample/gaugeExtra';

export const GAUGE_MODEL: ModelSpec = { id: 'gauge_keypoints', file: 'meterlens_v2/gauge_keypoints.onnx', bytes: 12_688_474, input: [384, 384] };

/** gauge_meta.json → keypointNames / kindNames (index = logit position). */
const KEYS = ['Tâm', 'Đầu kim', 'Vạch min', 'Vạch giữa 1', 'Vạch giữa 2', 'Vạch max'];
const KEY_COLORS = ['#ef4444', '#ef4444', '#2563eb', '#16a34a', '#16a34a', '#2563eb'];
const KINDS = ['Mặt quạt', 'Mặt tròn', 'Mặt thẳng'];
const NEEDLE_CONF = 0.5;
const TICK_CONF = 0.4;
/** Dial radius as a fraction of the frame in the padded retry view. */
const FRAME_DIAL_FRACTION = 0.28;

export interface GaugeParams {
  minVal: number;
  maxVal: number;
  unit: string;
  /** How the needle position is read: auto (by detected face type), by angle, or by straight projection. */
  mode: 'auto' | 'angle' | 'linear';
}

export interface GaugeRaw {
  kpts: Vec2[];
  conf: number[];
  kindProbs: number[];
  /** The padded, zoomed-out view the model actually read (only when the close-up retry was used). */
  reframed: HTMLCanvasElement | null;
  meta: RunMeta;
}

/** A retry is only worth building when the first pass returned usable tick points. */
const finitePoints = (kpts: Vec2[]): boolean => kpts.every((k) => Number.isFinite(k.x) && Number.isFinite(k.y));

export const gaugeMode: LensMode<GaugeParams, GaugeRaw> = {
  id: 'gauge',
  name: 'Đồng hồ đo',
  hint: 'Chụp thẳng mặt đồng hồ, thấy rõ kim và vạch nhỏ nhất / lớn nhất.',
  model: GAUGE_MODEL,
  defaultParams: { minVal: 0, maxVal: 10, unit: 'bar', mode: 'auto' },
  async run(ctx: RunContext): Promise<GaugeRaw> {
    const detect = async (source: HTMLCanvasElement): Promise<GaugeRaw> => {
      const out = await ctx.runner.run(GAUGE_MODEL, inputTensor(ctx, source, GAUGE_MODEL.input), ['keypoints', 'conf', 'kind_logits']);
      const kpts: Vec2[] = [];
      for (let i = 0; i + 1 < out[0].length; i += 2) kpts.push({ x: out[0][i], y: out[0][i + 1] });
      return { kpts, conf: Array.from(out[1]), kindProbs: softmax(out[2]), reframed: null, meta: ctx.runner.snapshot() };
    };
    const first = await detect(ctx.image);
    if (Math.min(...first.conf) >= NEEDLE_CONF || first.kpts.length !== 6 || !finitePoints(first.kpts.slice(2))) return first;
    // `conf` is one image-wide score that drops sharply when the dial fills the frame — the usual
    // way people photograph a gauge. Retry on a padded view where the dial keeps its surroundings.
    const view = padAround(ctx.image, boundingRegion(first.kpts.slice(2), ctx.image.width, ctx.image.height), FRAME_DIAL_FRACTION);
    const second = await detect(view.canvas);
    if (Math.min(...second.conf) <= Math.min(...first.conf)) return first;
    return { ...second, kpts: second.kpts.map((k) => fromReframed(k, view, ctx.image)), reframed: view.canvas };
  },
  decode,
  sample: gaugeSample,
  extraSamples: [temperatureGaugeSample],
};

function decode(raw: GaugeRaw, params: GaugeParams, dctx: DecodeContext): LensResult<GaugeRaw> {
  const { width, height } = dctx.image;
  const overlay = emptyOverlay();
  if (dctx.debug && raw.reframed) {
    overlay.inset = raw.reframed; // the padded view the model read
    overlay.insetLabel = 'khung mở rộng → model';
  }
  const warnings: string[] = [];
  const rows: { label: string; value: string }[] = [];
  const p = raw.kpts.map((k) => toPixel(k, width, height));
  const [center, tip, tMin, t1, t2, tMax] = p;
  const conf = raw.conf;
  const valid = raw.kpts.every((k) => Number.isFinite(k.x) && Number.isFinite(k.y)) && raw.kpts.length === 6 && conf.length === 6;

  raw.kpts.forEach((k, i) => overlay.points.push({ ...k, label: KEYS[i], conf: conf[i], color: KEY_COLORS[i] }));
  if (valid) overlay.lines.push([0, 1]);

  const detected = argmax(raw.kindProbs);
  // A manual override picks the reading method, not the face type: keep the detected face
  // when it is angular, otherwise fall back to the dial geometry the angle maths assumes.
  const kindIndex = params.mode === 'auto' ? detected : params.mode === 'linear' ? 2 : detected === 2 ? 1 : detected;
  const kindLabel = params.mode === 'angle' ? 'Theo góc quét' : params.mode === 'linear' ? 'Theo chiều dài' : (KINDS[kindIndex] ?? '—');
  const angular = kindIndex !== 2;
  let fraction = 0.5;
  let outside = 0;
  if (valid) {
    if (angular) {
      const angle = (q: Vec2): number => Math.atan2(q.y - center.y, q.x - center.x);
      const a0 = angle(tMin);
      const sweep = unwrapSweep(a0, angle(tMax), [t1, t2].map(angle));
      ({ fraction, outside } = fractionAlongSweep(a0, sweep, angle(tip)));
      const radius = [tMin, t1, t2, tMax].reduce((sum, q) => sum + distance(center, q), 0) / 4;
      overlay.arcs.push({ center: { x: center.x / width, y: center.y / height }, radius, startAngle: a0, endAngle: a0 + sweep });
      rows.push({ label: 'Góc quét', value: `${Math.round((Math.abs(sweep) * 180) / Math.PI)}°` });
    } else {
      ({ fraction, outside } = projectionFraction(tMin, tMax, tip));
      overlay.lines.push([2, 5]);
    }
  }

  const span = params.maxVal - params.minVal;
  const spanOk = Number.isFinite(span) && span !== 0;
  const digits = decimalsForSpan(Math.abs(span));
  const value = params.minVal + fraction * span;
  const needleOk = valid && (conf[0] ?? 0) >= NEEDLE_CONF && (conf[1] ?? 0) >= NEEDLE_CONF;
  const ticksOk = valid && Math.min(conf[2] ?? 0, conf[5] ?? 0) >= TICK_CONF;

  if (!valid) warnings.push('Model trả về toạ độ không hợp lệ. Hãy thử lại với ảnh khác.');
  else if (!needleOk) warnings.push('Không nhìn thấy rõ kim và tâm đồng hồ. Hãy chụp thẳng mặt đo, tránh phản chiếu và lấy nét rõ.');
  else if (!ticksOk) warnings.push('Vạch nhỏ nhất / lớn nhất chưa rõ. Chụp đủ mặt đo để thấy hai vạch ngoài cùng.');
  if (spanOk === false) warnings.push('Giá trị nhỏ nhất và lớn nhất phải khác nhau. Hãy nhập lại thang đo.');
  if (outside > 0.03) warnings.push('Kim nằm ngoài phạm vi min – max của thang đo; kết quả đã được giới hạn.');

  const digitsText = (v: number): string => formatNumber(v, digits);
  const ok = needleOk && spanOk;
  const display = ok ? `${digitsText(value)} ${params.unit}`.trim() : 'Chưa đọc được';
  overlay.tags.push({ x: 0.02, y: 0.04, text: display, color: ok && ticksOk ? '#16a34a' : '#dc2626' });
  if (valid && spanOk) {
    overlay.tags.push({ x: raw.kpts[2].x, y: raw.kpts[2].y, text: `min ${digitsText(params.minVal)}`, color: '#2563eb' });
    overlay.tags.push({ x: raw.kpts[5].x, y: raw.kpts[5].y, text: `max ${digitsText(params.maxVal)}`, color: '#2563eb' });
  }
  rows.unshift({ label: 'Vị trí kim trên thang', value: valid ? `${Math.round(fraction * 100)}%` : '—' });
  rows.unshift({ label: 'Loại mặt đo', value: `${kindLabel}${params.mode === 'auto' ? ` (${Math.round((raw.kindProbs[kindIndex] ?? 0) * 100)}%)` : ''}` });
  rows.push({ label: 'Độ tin cậy keypoint', value: conf.map((c) => `${Math.round(c * 100)}%`).join(' · ') });

  return makeResult(raw, raw.meta, {
    value: ok ? value : null,
    unit: params.unit,
    display,
    detail: ok ? `${kindLabel} · thang ${digitsText(params.minVal)} – ${digitsText(params.maxVal)} ${params.unit}` : 'Chưa xác định được kim đo',
    confidence: valid ? Math.min(...conf) : null,
    reliable: ok && ticksOk,
    warnings,
    overlay,
    rows,
    copyText: `STEM Pocket Lab · Đồng hồ đo: ${display}`,
  });
}
