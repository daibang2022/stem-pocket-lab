import type { InferenceSession, Tensor } from 'onnxruntime-web';
import type { OrtModule } from './ortLoader';
import type { ModelSpec } from './lensTypes';
import { resizeForModel, toNCHW } from './imagePrep';

/**
 * Everything a lens needs to run its models. Created per inference by the UI
 * layer; lenses never import the ORT runtime themselves so the heavy bundle
 * stays out of the initial page load.
 */
export interface RunContext {
  /** Working image (already downscaled to a sane resolution). */
  image: HTMLCanvasElement;
  ort: OrtModule;
  /** Loads + caches sessions and runs single-input models with timing. */
  runner: ModelRunner;
  debug: boolean;
}

/** Converts image pixels to the NCHW float32 tensor a model expects (input name: `input`). */
export function inputTensor(ctx: RunContext, source: HTMLCanvasElement, size: readonly [number, number]): Tensor {
  const resized = resizeForModel(source, size);
  return new ctx.ort.Tensor('float32', toNCHW(resized), [1, 3, size[1], size[0]]);
}

export interface RunMeta {
  /** Cumulative inference time (ms) per model id. */
  times: Record<string, number>;
  /** Inference calls per model id (a lens may call a model twice, e.g. both orientations). */
  runs: Record<string, number>;
}

export class ModelRunner {
  readonly times: Record<string, number> = {};
  readonly runs: Record<string, number> = {};

  private readonly getSession: (spec: ModelSpec) => Promise<InferenceSession>;

  constructor(getSession: (spec: ModelSpec) => Promise<InferenceSession>) {
    this.getSession = getSession;
  }

  async run(spec: ModelSpec, tensor: Tensor, outputs: string[]): Promise<Float32Array[]> {
    const session = await this.getSession(spec);
    const started = performance.now();
    const result = await session.run({ input: tensor });
    this.times[spec.id] = (this.times[spec.id] ?? 0) + Math.round(performance.now() - started);
    this.runs[spec.id] = (this.runs[spec.id] ?? 0) + 1;
    return outputs.map((name) => toFloat(result[name]?.data, name));
  }

  snapshot(): RunMeta {
    return { times: { ...this.times }, runs: { ...this.runs } };
  }
}

function toFloat(data: Tensor['data'] | undefined, name: string): Float32Array {
  if (!data) throw new Error(`Model không trả về đầu ra "${name}".`);
  return data instanceof Float32Array ? data : new Float32Array(data as ArrayLike<number>);
}
