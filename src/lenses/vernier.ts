import type { DecodeContext, Lens, LensMode, LensResult, ModelSpec, RunContext, RunMeta } from '../core/lensTypes';
import { emptyOverlay, makeResult } from '../core/lensTypes';
import { argmax, clamp, formatNumber, sigmoid, snapToStep, softmax } from '../core/mathUtils';
import { inputTensor } from '../core/infer';
import { resizeForModel } from '../core/imagePrep';
import { vernierSample } from '../sample/sampleVernier';

export type ScaleId = 'caliper_002' | 'caliper_005' | 'micrometer_001';

export interface ScaleSpec {
  id: ScaleId;
  label: string;
  resolution: number;
  max: number;
}

/** vernierlens_meta.json → scaleTypes / scaleSpecs (array index = logit position). */
export const SCALES: ScaleSpec[] = [
  { id: 'caliper_002', label: 'Thước kẹp độ chia 0,02 mm', resolution: 0.02, max: 100 },
  { id: 'caliper_005', label: 'Thước kẹp độ chia 0,05 mm', resolution: 0.05, max: 100 },
  { id: 'micrometer_001', label: 'Panme độ chia 0,01 mm', resolution: 0.01, max: 25 },
];

const MODEL: ModelSpec = { id: 'vernierlens_v1', file: 'vernierlens_v2/vernierlens_v1.onnx', bytes: 4_657_298, input: [512, 128] };

/** sigmoid(present_logit) below this = the model does not see a caliper/micrometer. */
export const PRESENT_THRESHOLD = 0.5;
const SCALE_CONFIDENT = 0.7;

export interface VernierParams {
  scaleMode: 'auto' | ScaleId;
}

export interface VernierRaw {
  mmNorm: number;
  scaleProbs: number[];
  present: number;
  meta: RunMeta;
}

async function run(ctx: RunContext): Promise<VernierRaw> {
  const out = await ctx.runner.run(MODEL, inputTensor(ctx, ctx.image, MODEL.input), ['mm_norm', 'scale_logits', 'present_logit']);
  return { mmNorm: out[0][0] ?? NaN, scaleProbs: softmax(out[1]), present: sigmoid(out[2][0] ?? NaN), meta: ctx.runner.snapshot() };
}

function decode(raw: VernierRaw, params: VernierParams, dctx: DecodeContext): LensResult<VernierRaw> {
  const overlay = emptyOverlay();
  if (dctx.debug) {
    overlay.inset = resizeForModel(dctx.image, MODEL.input); // what the network sees after resize
    overlay.insetLabel = 'ảnh vào model (512×128)';
  }
  const warnings: string[] = [];
  const rows: { label: string; value: string }[] = [];
  const finite = Number.isFinite(raw.mmNorm) && Number.isFinite(raw.present) && raw.scaleProbs.every(Number.isFinite);
  const scaleIndex = params.scaleMode === 'auto' ? argmax(raw.scaleProbs) : SCALES.findIndex((s) => s.id === params.scaleMode);
  const scale = SCALES[scaleIndex] ?? SCALES[0];
  const scaleProb = raw.scaleProbs[scaleIndex] ?? 0;
  const rawMm = clamp(finite ? raw.mmNorm : 0, 0, 1) * scale.max;
  const mm = snapToStep(rawMm, scale.resolution);
  const seen = finite && raw.present >= PRESENT_THRESHOLD;

  if (!finite) warnings.push('Model trả về kết quả không hợp lệ. Hãy thử lại với ảnh khác.');
  else if (!seen) warnings.push('Không nhìn thấy thước kẹp / panme trong ảnh. Hãy chụp gần phần vạch số, đủ sáng và lấy nét rõ.');
  else if (params.scaleMode === 'auto' && scaleProb < SCALE_CONFIDENT) warnings.push(`Chưa chắc loại thước (xác suất ${Math.round(scaleProb * 100)}%). Có thể chọn thủ công bên dưới.`);

  const display = seen ? `${formatNumber(mm, 2)} mm` : 'Không nhìn thấy thước';
  overlay.tags.push({ x: 0.02, y: 0.06, text: display, color: seen ? '#16a34a' : '#dc2626' });
  if (seen) overlay.meter = { fraction: clamp(rawMm / scale.max, 0, 1), label: `0 – ${formatNumber(scale.max, 0)} mm`, color: '#2563eb' };

  const typeRow = seen || raw.present >= PRESENT_THRESHOLD / 2 ? `${scale.label}${params.scaleMode === 'auto' ? ` (${Math.round(scaleProb * 100)}%)` : ' (chọn tay)'}` : 'Chưa xác định — không nhìn thấy thước';
  rows.push({ label: 'Loại thước', value: typeRow });
  if (raw.scaleProbs.length === SCALES.length) {
    rows.push({ label: 'Xác suất loại', value: raw.scaleProbs.map((p, i) => `${SCALES[i].id} ${Math.round(p * 100)}%`).join(' · ') });
  }
  rows.push({ label: 'Giá trị trước khi làm tròn', value: seen ? `${formatNumber(rawMm, 3)} mm` : '—' });
  rows.push({ label: 'Xác suất thấy thước', value: Number.isFinite(raw.present) ? `${Math.round(raw.present * 100)}%` : '—' });

  return makeResult(raw, raw.meta, {
    value: seen ? mm : null,
    unit: 'mm',
    display,
    detail: seen ? `${scale.label} · làm tròn theo độ chia ${formatNumber(scale.resolution, 2)} mm` : 'Không nhìn thấy thước kẹp / panme trong ảnh',
    confidence: finite ? (seen ? (raw.present + scaleProb) / 2 : raw.present) : null,
    reliable: seen && scaleProb >= SCALE_CONFIDENT,
    warnings,
    overlay,
    rows,
    copyText: `STEM Pocket Lab · ${scale.label}: ${display}`,
  });
}

const readingMode: LensMode<VernierParams, VernierRaw> = {
  id: 'reading',
  name: 'Đọc số',
  hint: 'Chụp ngang, gần phần trượt của thước kẹp hoặc số hàng của panme.',
  model: MODEL,
  defaultParams: { scaleMode: 'auto' },
  run,
  decode,
  sample: vernierSample,
};

export const vernierLens: Lens = {
  id: 'vernier',
  name: 'Thước kẹp / Panme',
  tagline: 'Đọc số đo từ thước kẹp và panme',
  description: 'Nhận diện loại thước (0,02 mm · 0,05 mm · 0,01 mm) và ước lượng số đo trực tiếp từ ảnh vạch.',
  version: 'v2',
  accent: '#2563eb',
  icon: 'ruler',
  modes: [readingMode],
};
