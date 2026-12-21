import type { RunContext, RunMeta } from './infer';
import type { Backend } from './ortLoader';

export type { RunContext, RunMeta };

/** One ONNX file inside public/models, loaded lazily on first use. */
export interface ModelSpec {
  /** Stable id — also the key of the cached ORT session. */
  id: string;
  /** Path relative to `public/models/`. */
  file: string;
  bytes: number;
  /** Model input size as [width, height]. */
  input: readonly [number, number];
}

/** Point in normalized image coordinates (0..1, origin top-left). */
export interface Vec2 {
  x: number;
  y: number;
}

export interface OverlayPoint extends Vec2 {
  label?: string;
  /** 0..1 — shown next to the label when present. */
  conf?: number;
  color?: string;
}

export interface OverlayMask {
  width: number;
  height: number;
  /** Per-cell probability in [0..1], row-major. */
  data: Float32Array;
  color: string;
  /** Fill opacity at probability 1. */
  alpha: number;
}

export interface OverlayTag extends Vec2 {
  text: string;
  color?: string;
}

export interface OverlayArc {
  center: Vec2;
  /** In pixels of the image the overlay is drawn on. */
  radius: number;
  startAngle: number;
  endAngle: number;
  color?: string;
}

export interface OverlayMeter {
  fraction: number;
  label: string;
  color: string;
}

export interface OverlayGrid {
  rows: number;
  cols: number;
  /** Normalized sample coordinates, row-major. */
  u: Float32Array;
  v: Float32Array;
}

/** Declarative overlay: lenses describe *what* to draw, the canvas layer decides *how*. */
export interface OverlaySpec {
  points: OverlayPoint[];
  /** Pairs of point indices joined by a line. */
  lines: Array<[number, number]>;
  /** Closed polygon in normalized coordinates (e.g. the crop sent to a second model). */
  polygon?: Vec2[];
  segments: Array<{ from: Vec2; to: Vec2; color?: string; dashed?: boolean }>;
  arcs: OverlayArc[];
  masks: OverlayMask[];
  tags: OverlayTag[];
  meter?: OverlayMeter;
  /** Result image for a before/after comparison (DocRectify). */
  processed?: HTMLCanvasElement | null;
  /** Small picture-in-picture, e.g. the crop fed to a second model. */
  inset?: HTMLCanvasElement | null;
  /** Caption drawn over the inset; defaults to the resistor strip wording. */
  insetLabel?: string;
  /** Debug-only wireframe (dewarp grid). */
  grid?: OverlayGrid | null;
}

export interface DetailRow {
  label: string;
  value: string;
}

export interface LensResult<Raw = unknown> {
  /** Main numeric reading (in `unit`), or null when it cannot be trusted. */
  value: number | null;
  unit: string;
  /** Headline text, e.g. "1,00 kΩ ±5%". */
  display: string;
  /** Secondary line: how the reading was obtained. */
  detail: string;
  /** Overall confidence 0..1 when meaningful. */
  confidence: number | null;
  reliable: boolean;
  warnings: string[];
  overlay: OverlaySpec;
  rows: DetailRow[];
  copyText: string;
  raw: Raw;
  meta: RunMeta;
}

export interface RuntimeStats {
  backend: Backend;
  loadedModels: number;
  loadedBytes: number;
}

export interface DecodeContext {
  /** Canvas the normalized coordinates refer to. */
  image: HTMLCanvasElement;
  debug: boolean;
  stats: RuntimeStats;
}

export interface SampleSpec {
  label: string;
  /** Draws a synthetic test image on a canvas (no network, no photo needed). */
  make(): HTMLCanvasElement;
  /** Mode params that match the drawing (e.g. the values of the two reference marks it shows). */
  params?: Record<string, unknown>;
  /** Extra params the self-test runs on the same sample (e.g. a second model that is off by default). */
  selftestParams?: Record<string, unknown>;
  /** The sample is a drawing the model is expected to reject — a low-confidence answer is correct. */
  expectUnreliable?: boolean;
}

export interface LensMode<Params = never, Raw = unknown> {
  id: string;
  name: string;
  hint: string;
  model: ModelSpec;
  /** Additional models the mode downloads on demand (e.g. a second-stage reader). */
  extraModels?: ModelSpec[];
  defaultParams: Params;
  /** Param keys whose change requires a fresh inference (all others only re-decode). */
  inferKeys?: readonly string[];
  run(ctx: RunContext, params: Params): Promise<Raw>;
  /** Pure post-processing: raw model outputs + params → reading & overlay. */
  decode(raw: Raw, params: Params, ctx: DecodeContext): LensResult<Raw>;
  /** Synthetic sample image for trying the mode without a photo. */
  sample: SampleSpec;
  /** Extra built-in presets shown next to `sample` (never used by the self-test). */
  extraSamples?: SampleSpec[];
}

/** A plugin: drop one file in src/lenses + one folder in public/models and register it. */
export interface Lens {
  id: string;
  name: string;
  tagline: string;
  description: string;
  version: string;
  beta?: boolean;
  accent: string;
  icon: string;
  modes: LensMode<any, any>[];
}

export type AnyMode = LensMode<any, any>;

export const emptyOverlay = (): OverlaySpec => ({ points: [], lines: [], segments: [], arcs: [], masks: [], tags: [] });

export function makeResult<Raw>(raw: Raw, meta: RunMeta, patch: Partial<LensResult<Raw>>): LensResult<Raw> {
  return {
    value: null,
    unit: '',
    display: '',
    detail: '',
    confidence: null,
    reliable: false,
    warnings: [],
    overlay: emptyOverlay(),
    rows: [],
    copyText: '',
    raw,
    meta,
    ...patch,
  };
}
