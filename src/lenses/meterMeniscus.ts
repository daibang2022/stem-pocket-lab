import type { DecodeContext, LensMode, LensResult, ModelSpec, RunContext, RunMeta, Vec2 } from '../core/lensTypes';
import { emptyOverlay, makeResult } from '../core/lensTypes';
import { decimalsForSpan, formatNumber, sigmoid } from '../core/mathUtils';
import { projectionFraction, toPixel } from '../core/geometry';
import { inputTensor } from '../core/infer';
import { boundingRegion, fromReframed, padAround, type ReframedView } from '../core/reframe';
import { meniscusSample } from '../sample/sampleMeniscus';
import { blueMeniscusSample } from '../sample/meniscusExtra';

export const MENISCUS_MODEL: ModelSpec = { id: 'meniscus_net', file: 'meterlens_v2/meniscus_net.onnx', bytes: 4_304_658, input: [384, 384] };

/** meniscus_meta.json → keypointNames / maskChannels (index = logit position). */
const KEYS = ['Mốc dưới', 'Mốc giữa', 'Mốc trên', 'Tâm meniscus', 'Mép meniscus'];
const KEY_COLORS = ['#2563eb', '#94a3b8', '#2563eb', '#ef4444', '#ef4444'];
const MASK_SIZE = 64;
const MASK_PLANES = 2;
const MENISCUS_CONF = 0.5;
const REF_CONF = 0.4;
/** Half-height of the reference marks as a fraction of the frame in the padded retry view. */
const FRAME_TUBE_FRACTION = 0.15;

export interface MeniscusParams {
  /** Value of the lower reference mark (highlighted "Mốc dưới"). */
  vLow: number;
  /** Value of the upper reference mark (highlighted "Mốc trên"). */
  vHigh: number;
  unit: string;
}

export interface MeniscusRaw {
  kpts: Vec2[];
  conf: number[];
  /** sigmoid(mask_logits): plane 0 = liquid, plane 1 = meniscus band (64×64 each). */
  maskProbs: Float32Array;
  /** The padded, zoomed-out view the model actually read (only when the close-up retry was used). */
  reframed: ReframedView | null;
  meta: RunMeta;
}

/** Retry is only safe when the first pass returned finite keypoints. */
const finitePoints = (kpts: Vec2[]): boolean => kpts.every((k) => Number.isFinite(k.x) && Number.isFinite(k.y));

/**
 * Resamples one 64×64 mask plane from the padded view's frame into the source image's frame.
 * Cells that fall outside the view (padding) become 0.
 */
function remapMask(mask: Float32Array, plane: number, view: ReframedView, image: { width: number; height: number }): Float32Array {
  const n = MASK_SIZE;
  const src = mask.subarray(plane * n * n, (plane + 1) * n * n);
  const out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    const vy = ((j / (n - 1)) * image.height * view.scale + view.oy) / view.size;
    for (let i = 0; i < n; i++) {
      const vx = ((i / (n - 1)) * image.width * view.scale + view.ox) / view.size;
      if (vx < 0 || vx > 1 || vy < 0 || vy > 1) continue;
      const fx = vx * (n - 1);
      const fy = vy * (n - 1);
      const x0 = Math.min(n - 2, Math.floor(fx));
      const y0 = Math.min(n - 2, Math.floor(fy));
      const ax = fx - x0;
      const ay = fy - y0;
      const i00 = y0 * n + x0;
      out[j * n + i] =
        src[i00] * (1 - ax) * (1 - ay) + src[i00 + 1] * ax * (1 - ay) + src[i00 + n] * (1 - ax) * ay + src[i00 + n + 1] * ax * ay;
    }
  }
  return out;
}

export const meniscusMode: LensMode<MeniscusParams, MeniscusRaw> = {
  id: 'meniscus',
  name: 'Mực nước',
  hint: 'Chụp ngang vùng meniscus, thấy rõ các vạch chia gần mặt thoáng.',
  model: MENISCUS_MODEL,
  defaultParams: { vLow: 10, vHigh: 20, unit: 'mL' },
  async run(ctx: RunContext): Promise<MeniscusRaw> {
    const detect = async (source: HTMLCanvasElement): Promise<MeniscusRaw> => {
      const out = await ctx.runner.run(MENISCUS_MODEL, inputTensor(ctx, source, MENISCUS_MODEL.input), ['keypoints', 'conf', 'mask_logits']);
      const kpts: Vec2[] = [];
      for (let i = 0; i + 1 < out[0].length; i += 2) kpts.push({ x: out[0][i], y: out[0][i + 1] });
      const maskProbs = Float32Array.from(out[2], sigmoid);
      return { kpts, conf: Array.from(out[1]), maskProbs, reframed: null, meta: ctx.runner.snapshot() };
    };
    const score = (raw: MeniscusRaw): number => Math.min(raw.conf[0] ?? 0, raw.conf[2] ?? 0, raw.conf[3] ?? 0);
    const first = await detect(ctx.image);
    if (score(first) >= REF_CONF || first.kpts.length !== 5 || !finitePoints(first.kpts)) return first;
    // Like the dial model, this one needs the tube to keep some surroundings: retry on a padded view.
    const view = padAround(ctx.image, boundingRegion([first.kpts[0], first.kpts[2], first.kpts[3]], ctx.image.width, ctx.image.height), FRAME_TUBE_FRACTION);
    const second = await detect(view.canvas);
    if (score(second) <= score(first)) return first;
    return { ...second, kpts: second.kpts.map((k) => fromReframed(k, view, ctx.image)), reframed: view };
  },
  decode,
  sample: meniscusSample,
  extraSamples: [blueMeniscusSample],
};

function decode(raw: MeniscusRaw, params: MeniscusParams, dctx: DecodeContext): LensResult<MeniscusRaw> {
  const { width, height } = dctx.image;
  const overlay = emptyOverlay();
  if (dctx.debug && raw.reframed) {
    overlay.inset = raw.reframed.canvas; // the padded view the model read
    overlay.insetLabel = 'khung mở rộng → model';
  }
  const warnings: string[] = [];
  const rows: { label: string; value: string }[] = [];
  const p = raw.kpts.map((k) => toPixel(k, width, height));
  const [low, mid, high, center, rim] = p;
  const conf = raw.conf;
  const valid = raw.kpts.length === 5 && conf.length === 5 && raw.kpts.every((k) => Number.isFinite(k.x) && Number.isFinite(k.y));

  if (raw.maskProbs.length >= MASK_SIZE * MASK_SIZE * MASK_PLANES) {
    const cells = MASK_SIZE * MASK_SIZE;
    // A retry read a padded view: its masks live in that frame and must be mapped back.
    const plane = (index: number): Float32Array =>
      raw.reframed ? remapMask(raw.maskProbs, index, raw.reframed, { width, height }) : raw.maskProbs.subarray(index * cells, (index + 1) * cells);
    overlay.masks.push({ width: MASK_SIZE, height: MASK_SIZE, data: plane(0), color: '#2563eb', alpha: 0.32 });
    overlay.masks.push({ width: MASK_SIZE, height: MASK_SIZE, data: plane(1), color: '#f59e0b', alpha: 0.5 });
  }
  raw.kpts.forEach((k, i) => overlay.points.push({ ...k, label: KEYS[i], conf: conf[i], color: KEY_COLORS[i] }));

  let fraction = 0.5;
  let outside = 0;
  if (valid) {
    ({ fraction, outside } = projectionFraction(low, high, center));
    overlay.lines.push([0, 2]);
    // guide line across the tube at the meniscus level
    const half = Math.abs(rim.x - center.x) || width * 0.05;
    overlay.segments.push({ from: { x: (center.x - half * 1.6) / width, y: center.y / height }, to: { x: (center.x + half * 1.6) / width, y: center.y / height }, color: '#ef4444' });
  }

  const span = params.vHigh - params.vLow;
  const spanOk = Number.isFinite(span) && span !== 0;
  const digits = decimalsForSpan(Math.abs(span));
  const value = params.vLow + fraction * span;
  const seen = valid && (conf[3] ?? 0) >= MENISCUS_CONF;
  const refsOk = valid && Math.min(conf[0] ?? 0, conf[2] ?? 0) >= REF_CONF;
  const digitsText = (v: number): string => formatNumber(v, digits);

  if (!valid) warnings.push('Model trả về toạ độ không hợp lệ. Hãy thử lại với ảnh khác.');
  else if (!seen) warnings.push('Không nhìn thấy rõ mặt khum (meniscus) trong ảnh. Hãy chụp gần, ngang tầm mắt và lấy nét rõ.');
  else if (!refsOk) warnings.push('Hai vạch mốc (trên / dưới) chưa rõ. Chụp sao cho thấy các vạch chia quanh mặt thoáng.');
  if (!spanOk) warnings.push('Giá trị hai mốc phải khác nhau. Hãy nhập lại vLow và vHigh.');
  if (outside > 0.03) warnings.push('Meniscus nằm ngoài hai vạch mốc — kết quả được ngoại suy, hãy kiểm tra lại.');

  const ok = seen && spanOk;
  const display = ok ? `${digitsText(value)} ${params.unit}`.trim() : 'Chưa đọc được';
  overlay.tags.push({ x: 0.02, y: 0.04, text: display, color: ok && refsOk ? '#16a34a' : '#dc2626' });
  if (valid && spanOk) {
    overlay.tags.push({ x: raw.kpts[0].x, y: raw.kpts[0].y, text: `thấp ${digitsText(params.vLow)}`, color: '#2563eb' });
    overlay.tags.push({ x: raw.kpts[2].x, y: raw.kpts[2].y, text: `cao ${digitsText(params.vHigh)}`, color: '#2563eb' });
  }
  rows.push({ label: 'Vị trí giữa hai mốc', value: valid ? `${Math.round(fraction * 100)}%` : '—' });
  if (valid) rows.push({ label: 'Mốc giữa nằm ở', value: `${Math.round(projectionFraction(low, high, mid).fraction * 100)}% giữa hai mốc` });
  rows.push({ label: 'Độ tin cậy keypoint', value: conf.map((c) => `${Math.round(c * 100)}%`).join(' · ') });

  return makeResult(raw, raw.meta, {
    value: ok ? value : null,
    unit: params.unit,
    display,
    detail: ok ? `Nội suy giữa mốc ${digitsText(params.vLow)} và ${digitsText(params.vHigh)} ${params.unit}` : 'Chưa xác định được meniscus',
    confidence: valid ? Math.min(...conf) : null,
    reliable: ok && refsOk,
    warnings,
    overlay,
    rows,
    copyText: `STEM Pocket Lab · Mực nước: ${display}`,
  });
}
