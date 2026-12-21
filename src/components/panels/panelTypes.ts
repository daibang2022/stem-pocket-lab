import type { LensResult } from '../../core/lensTypes';

/** Shared props for the per-mode parameter forms. */
export interface PanelProps {
  params: Record<string, unknown>;
  /** Merge a partial update into the mode params (persisted by the app). */
  update: (patch: Record<string, unknown>) => void;
  result: LensResult<any> | null;
}
