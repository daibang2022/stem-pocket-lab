import type { Lens, ModelSpec } from '../core/lensTypes';
import { resistorLens } from './resistor';
import { vernierLens } from './vernier';
import { meterLens } from './meter';
import { docrectifyLens } from './docrectify';

/**
 * Plugin registry. To add a new STEM lens:
 *   1. create `src/lenses/<lens>.ts` exporting a `Lens`
 *   2. drop its ONNX files into `public/models/<lens>/`
 *   3. add one line to the array below (and a panel in components/panels if it has params)
 */
export const LENSES: Lens[] = [resistorLens, vernierLens, meterLens, docrectifyLens];

/** Roadmap slots shown on the home screen ("+ thêm lens sau"). */
export const PLANNED_LENS_COUNT = 20;

export function findLens(id: string | null | undefined): Lens | undefined {
  return LENSES.find((lens) => lens.id === id);
}

export function findMode(lens: Lens, modeId: string | null | undefined) {
  return lens.modes.find((mode) => mode.id === modeId) ?? lens.modes[0];
}

/** Every ONNX file a lens may download (main model of each mode + auxiliary models). */
export function lensModels(lens: Lens): ModelSpec[] {
  return lens.modes.flatMap((mode) => [mode.model, ...(mode.extraModels ?? [])]);
}

/** Total download size the first time every mode of a lens is used. */
export function lensTotalBytes(lens: Lens): number {
  return lensModels(lens).reduce((sum, model) => sum + model.bytes, 0);
}
