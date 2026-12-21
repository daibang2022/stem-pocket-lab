import type { DecodeContext, Lens, LensMode, LensResult, ModelSpec, RunContext, RunMeta } from '../core/lensTypes';
import { emptyOverlay, makeResult } from '../core/lensTypes';
import { isFiniteArray } from '../core/mathUtils';
import { inputTensor } from '../core/infer';
import { docSample } from '../sample/sampleDoc';
import { shadowDocumentSample } from '../sample/documentExtra';
import { applyGain, DEWARP_GRID, GAIN_RANGE, docCorners, warpDocument, type GainReport } from './docrectifyWarp';

export const DEWARP_MODEL: ModelSpec = { id: 'doc_dewarp', file: 'docrectify_v2/doc_dewarp.onnx', bytes: 4_837_931, input: [256, 256] };
export const CLEAN_MODEL: ModelSpec = { id: 'doc_clean', file: 'docrectify_v2/doc_clean.onnx', bytes: 2_486_502, input: [512, 512] };

/** docrectify_meta.json → dewarp.outputs: uv [1,2,64,64] (channel 0 = x, 1 = y), mask [1,1,64,64]. */
const CELLS = DEWARP_GRID * DEWARP_GRID;
/** Above this share of non-finite gain the clean-up is skipped: the model does not understand the image. */
const MAX_GAIN_NAN = 0.5;

export interface DocParams {
  dewarp: boolean;
  clean: boolean;
}

export interface DocRaw {
  uv: Float32Array;
  mask: Float32Array;
  dewarped: HTMLCanvasElement | null;
  processed: HTMLCanvasElement | null;
  cleanReport: GainReport | null;
  meta: RunMeta;
}

async function run(ctx: RunContext, params: DocParams): Promise<DocRaw> {
  const out = await ctx.runner.run(DEWARP_MODEL, inputTensor(ctx, ctx.image, DEWARP_MODEL.input), ['uv', 'mask']);
  const base: DocRaw = { uv: out[0], mask: out[1], dewarped: null, processed: null, cleanReport: null, meta: ctx.runner.snapshot() };
  if (!isFiniteArray(out[0]) || out[0].length < CELLS * 2 || out[1].length < CELLS) return base;
  const dewarped = params.dewarp ? warpDocument(ctx.image, out[0]) : null;
  if (!params.clean) return { ...base, dewarped };
  const source = dewarped ?? ctx.image;
  const gain = await ctx.runner.run(CLEAN_MODEL, inputTensor(ctx, source, CLEAN_MODEL.input), ['gain']);
  const { canvas, report } = applyGain(source, gain[0]);
  // A mostly non-finite gain means the clean-up would smear the page: keep the un-cleaned image instead.
  const applied = report.nanRatio <= MAX_GAIN_NAN;
  return { ...base, dewarped, processed: applied ? canvas : null, cleanReport: report, meta: ctx.runner.snapshot() };
}

function decode(raw: DocRaw, _params: DocParams, dctx: DecodeContext): LensResult<DocRaw> {
  const overlay = emptyOverlay();
  const warnings: string[] = [];
  const rows: { label: string; value: string }[] = [];
  const uvOk = isFiniteArray(raw.uv) && raw.uv.length >= CELLS * 2;
  const processed = raw.processed ?? raw.dewarped;

  if (uvOk) overlay.polygon = docCorners(raw.uv, dctx.image.width, dctx.image.height).map((c) => ({ x: c.x / dctx.image.width, y: c.y / dctx.image.height }));
  if (uvOk && dctx.debug) {
    overlay.grid = { rows: DEWARP_GRID, cols: DEWARP_GRID, u: raw.uv.subarray(0, CELLS), v: raw.uv.subarray(CELLS) };
    if (isFiniteArray(raw.mask) && raw.mask.length >= CELLS) overlay.masks.push({ width: DEWARP_GRID, height: DEWARP_GRID, data: raw.mask, color: '#22c55e', alpha: 0.22 });
  }
  overlay.processed = processed;

  if (!uvOk) warnings.push('Không nắn được tài liệu trong ảnh. Hãy chụp sao cho thấy rõ toàn bộ trang giấy.');
  const report = raw.cleanReport;
  if (report && report.nanRatio > 0.001) {
    const skipped = Math.round(report.nanRatio * 100);
    warnings.push(
      report.nanRatio > MAX_GAIN_NAN
        ? `Model làm sạch không tính được ${skipped}% ảnh (ảnh quá khác với dữ liệu huấn luyện) — đã bỏ bước làm sạch, giữ ảnh đã nắn.`
        : `Model làm sạch bỏ qua ${skipped}% ảnh — những vùng đó giữ nguyên ảnh gốc.`,
    );
  }
  if (report && report.nanRatio <= MAX_GAIN_NAN && report.clippedRatio > 0.05) {
    warnings.push(`Hệ số làm sạch bị giới hạn trong ${GAIN_RANGE[0]}–${GAIN_RANGE[1]} ở ${Math.round(report.clippedRatio * 100)}% ảnh — vùng đó có thể chưa đủ sáng.`);
  }
  const cleaned = !!raw.processed && !!report;
  const docArea = isFiniteArray(raw.mask) && raw.mask.length ? raw.mask.reduce((n, v) => n + (v > 0.5 ? 1 : 0), 0) / raw.mask.length : 0;
  rows.push({ label: 'Diện tích tài liệu ước tính', value: `${Math.round(docArea * 100)}% ảnh` });
  if (cleaned && Number.isFinite(report?.min)) rows.push({ label: 'Hệ số làm sạch (gain)', value: `${report.min.toFixed(2)} – ${report.max.toFixed(2)}` });
  rows.push({ label: 'Kích thước ảnh sau xử lý', value: processed ? `${processed.width} × ${processed.height}px` : '—' });

  const steps = [raw.dewarped ? 'đã nắn phẳng' : '', cleaned ? 'đã làm sạch' : ''].filter(Boolean);
  return makeResult(raw, raw.meta, {
    unit: '',
    display: steps.length ? `Đã xử lý: ${steps.join(' & ')}` : 'Ảnh gốc (chưa bật xử lý)',
    detail: processed ? 'Kéo thanh so sánh để xem trước / sau' : 'Bật nắn phẳng hoặc làm sạch ở dưới',
    confidence: uvOk ? 1 : null,
    reliable: uvOk && !!processed && (report ? report.nanRatio <= 0.2 : true),
    warnings,
    overlay,
    rows,
    copyText: `STEM Pocket Lab · Nắn phẳng tài liệu: ${processed ? `${processed.width}×${processed.height}px` : 'chưa xử lý'}`,
  });
}

const rectifyMode: LensMode<DocParams, DocRaw> = {
  id: 'rectify',
  name: 'Nắn & làm sạch',
  hint: 'Chụp cả trang tài liệu, tránh cắt mất góc giấy.',
  model: DEWARP_MODEL,
  extraModels: [CLEAN_MODEL],
  defaultParams: { dewarp: true, clean: false },
  inferKeys: ['dewarp', 'clean'],
  run,
  decode,
  sample: docSample,
  extraSamples: [shadowDocumentSample],
};

export const docrectifyLens: Lens = {
  id: 'docrectify',
  name: 'Nắn phẳng tài liệu',
  tagline: 'Làm phẳng trang giấy cong, khử bóng đổ (Beta)',
  description: 'Dựng lưới biến hình của trang giấy để nắn lại ảnh chụp, rồi nhân hệ số chiếu sáng để làm nền trắng đều.',
  version: 'v2',
  beta: true,
  accent: '#8b5cf6',
  icon: 'doc',
  modes: [rectifyMode],
};
