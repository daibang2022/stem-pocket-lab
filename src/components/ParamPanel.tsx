import type { ComponentType } from 'react';
import type { PanelProps } from './panels/panelTypes';
import { ResistorPanel } from './panels/ResistorPanel';
import { DocPanel, GaugePanel, MeniscusPanel, VernierPanel } from './panels/MeterPanels';

/** "lensId/modeId" → parameter form. A new lens with params adds one line here. */
const PANELS: Record<string, ComponentType<PanelProps>> = {
  'resistor/bands': ResistorPanel,
  'vernier/reading': VernierPanel,
  'meter/gauge': GaugePanel,
  'meter/meniscus': MeniscusPanel,
  'docrectify/rectify': DocPanel,
};

interface Props extends PanelProps {
  lensId: string;
  modeId: string;
}

export function ParamPanel({ lensId, modeId, ...rest }: Props) {
  const Panel = PANELS[`${lensId}/${modeId}`];
  return (
    <section className="panel params" aria-label="Tham số">
      <h3>Tham số</h3>
      {Panel ? <Panel {...rest} /> : <p className="params__empty">Công cụ này không có tham số.</p>}
    </section>
  );
}
