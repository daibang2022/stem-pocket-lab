import { useEffect } from 'react';
import type { Lens, LensResult } from '../core/lensTypes';
import type { ImageSource } from '../core/imagePrep';
import type { RuntimeSnapshot } from '../core/ortSession';
import { bytesToMiB, copyText, downloadCanvasPng, stampedFilename } from '../core/exportUtils';
import { useLensRunner, type Runner } from '../hooks/useLensRunner';
import type { EffectiveTheme } from '../hooks/useTheme';
import { LENSES, findMode, lensModels } from '../lenses/registry';
import { Stage, STAGE_BACKGROUND } from './Stage';
import { renderOverlayExport } from './OverlayCanvas';
import { ImageInput } from './ImageInput';
import { ParamPanel } from './ParamPanel';
import { ResultPanel } from './ResultPanel';
import { Icon } from './Icon';
import { Button, Toggle } from './ui';

export interface WorkImage {
  canvas: HTMLCanvasElement;
  label: string;
}

export type ImageHandler = (source: ImageSource, label: string) => Promise<void>;

interface Props {
  lens: Lens;
  image: WorkImage | null;
  onImage: ImageHandler;
  onClearImage: () => void;
  modeId: string;
  onMode: (modeId: string) => void;
  params: Record<string, unknown>;
  onParams: (patch: Record<string, unknown>) => void;
  debug: boolean;
  onDebug: (value: boolean) => void;
  theme: EffectiveTheme;
  runtime: RuntimeSnapshot;
  onResult: (result: LensResult<any>, image: WorkImage, lens: Lens, modeId: string) => void;
  onNavigate: (hash: string) => void;
  onToast: (message: string) => void;
}

/** Status line over the stage while a model (or the runtime it needs) is still loading. */
function progressText(lens: Lens, runtime: RuntimeSnapshot): string | null {
  for (const model of lensModels(lens)) {
    const progress = runtime.progress[model.id];
    if (!progress) continue;
    const what = progress.target === 'runtime' ? 'runtime ONNX' : model.id;
    if (progress.phase === 'download') return `Đang tải ${what}… ${Math.round((progress.loaded / progress.total) * 100)}%`;
    if (progress.phase === 'cache') return `Đang đọc ${what} từ cache…`;
    if (progress.phase === 'init') return 'Đang khởi tạo model…';
    return 'Đang nạp runtime ONNX…';
  }
  return null;
}

/** One lens at work: image viewer + params + result. Inference re-runs automatically on change. */
export function LensPage({
  lens,
  image,
  onImage,
  onClearImage,
  modeId,
  onMode,
  params,
  onParams,
  debug,
  onDebug,
  theme,
  runtime,
  onResult,
  onNavigate,
  onToast,
}: Props) {
  const mode = findMode(lens, modeId);
  const runner: Runner = useLensRunner(mode, params, image?.canvas ?? null, debug);
  const isDoc = lens.id === 'docrectify';
  // A sample may carry the params its drawing assumes — they are applied before the image,
  // so the very first run already uses them. Works for the canonical sample and any preset.
  const useImage: ImageHandler = async (source, label) => {
    const matched = [mode.sample, ...(mode.extraSamples ?? [])].find((item) => item.label === label);
    if (matched?.params) onParams(matched.params);
    await onImage(source, label);
  };

  useEffect(() => {
    if (runner.result && image && runner.runId > 0) onResult(runner.result, image, lens, mode.id);
  }, [runner.runId]);

  const copy = async (): Promise<void> => {
    const ok = await copyText(runner.result?.copyText ?? '');
    onToast(ok ? 'Đã sao chép kết quả.' : 'Không sao chép được — trình duyệt đã chặn clipboard.');
  };
  const exportPng = async (): Promise<void> => {
    if (!image) return;
    const overlay = runner.result?.overlay ?? null;
    const canvas = overlay?.processed ?? (overlay ? renderOverlayExport(image.canvas, overlay, STAGE_BACKGROUND[theme]) : image.canvas);
    await downloadCanvasPng(canvas, stampedFilename(lens.id));
    onToast('Đã xuất file PNG.');
  };

  return (
    <div className="page lens">
      <header className="lens__head">
        <h1>
          <span className="lens__icon" style={{ color: lens.accent }}>
            <Icon name={lens.icon} size={22} />
          </span>
          {lens.name}
          {lens.beta && <span className="badge">Beta</span>}
        </h1>
        <p>{lens.description}</p>
      </header>

      <div className="workspace">
        <div className="workspace__main">
          {image ? (
            <>
              <Stage
                image={image.canvas}
                overlay={runner.result?.overlay ?? null}
                compare={isDoc}
                theme={theme}
                status={runner.status}
                progressText={progressText(lens, runtime)}
                label={`${lens.name} — ${image.label}`}
              />
              <div className="stage-tools">
                <ImageInput compact onImage={useImage} sample={mode.sample} extraSamples={mode.extraSamples} onClear={onClearImage} />
                <Toggle label="Lớp debug" checked={debug} onChange={onDebug} hint="Keypoint, viền crop, lưới nắn, ảnh đầu vào model." />
              </div>
            </>
          ) : (
            <ImageInput compact={false} onImage={useImage} sample={mode.sample} extraSamples={mode.extraSamples} />
          )}
        </div>

        <aside className="workspace__side">
          {lens.modes.length > 1 && (
            <div className="segmented modes" role="tablist" aria-label="Chế độ">
              {lens.modes.map((item) => (
                <button key={item.id} type="button" role="tab" aria-selected={item.id === mode.id} className={`segmented__item${item.id === mode.id ? ' is-active' : ''}`} onClick={() => onMode(item.id)}>
                  {item.name}
                  <small>{bytesToMiB(item.model.bytes)}</small>
                </button>
              ))}
            </div>
          )}
          <p className="mode-hint">{mode.hint}</p>
          <ResultPanel
            result={runner.result}
            status={runner.status}
            error={runner.error}
            runtime={runtime}
            onCopy={() => void copy()}
            onExport={() => void exportPng()}
            exportLabel={isDoc ? 'Tải PNG đã nắn' : 'Xuất PNG'}
            onRerun={() => void runner.rerun()}
            extra={
              isDoc ? (
                <SendTo
                  processed={runner.result?.overlay.processed ?? null}
                  onNavigate={onNavigate}
                  onUseImage={(canvas) => onImage(canvas, 'ảnh đã nắn')}
                />
              ) : null
            }
          />
          <ParamPanel lensId={lens.id} modeId={mode.id} params={params} update={onParams} result={runner.result} />
        </aside>
      </div>
    </div>
  );
}

/** "Send the rectified page to another lens" — the bridge from DocRectify into the measuring tools. */
function SendTo({ processed, onNavigate, onUseImage }: { processed: HTMLCanvasElement | null; onNavigate: (hash: string) => void; onUseImage: (canvas: HTMLCanvasElement) => Promise<void> }) {
  return (
    <div className="sendto">
      <p>Chuyển ảnh đã nắn sang lens khác</p>
      <div className="sendto__row">
        {LENSES.filter((lens) => lens.id !== 'docrectify').map((lens) => (
          <Button
            key={lens.id}
            size="sm"
            disabled={!processed}
            onClick={() => {
              if (processed) void onUseImage(processed);
              onNavigate(`#/lens/${lens.id}`);
            }}
          >
            <Icon name={lens.icon} size={16} /> {lens.name}
          </Button>
        ))}
      </div>
    </div>
  );
}
