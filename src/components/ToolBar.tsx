import type { CSSProperties } from 'react';
import type { Lens } from '../core/lensTypes';
import type { RuntimeSnapshot } from '../core/ortSession';
import { LENSES, lensModels } from '../lenses/registry';
import { Icon } from './Icon';
interface Props {
  current: string | null;
  runtime: RuntimeSnapshot;
  onHome: () => void;
  onPick: (lens: Lens) => void;
}

/** Sticky tool bar (lens view): home + one chip per lens. Scrolls horizontally on phones. */
export function ToolBar({ current, runtime, onHome, onPick }: Props) {
  return (
    <nav className="toolbar" aria-label="Chọn công cụ">
      <button type="button" className={`toolbar__chip${current === null ? ' is-active' : ''}`} onClick={onHome} aria-current={current === null ? 'page' : undefined}>
        <Icon name="home" size={16} />
        <span>Trang chủ</span>
      </button>
      {LENSES.map((lens) => {
        const active = lens.id === current;
        const models = lensModels(lens);
        const state = models.every((model) => runtime.models.some((m) => m.id === model.id));
        return (
          <button key={lens.id} type="button" className={`toolbar__chip${active ? ' is-active' : ''}`} style={{ '--accent': lens.accent } as CSSProperties} onClick={() => onPick(lens)} aria-current={active ? 'page' : undefined}>
            <Icon name={lens.icon} size={16} />
            <span>{lens.name}</span>
            {state && <span className="dot dot--ok" title="Model đã tải" aria-label="Model đã tải" />}
          </button>
        );
      })}
    </nav>
  );
}
