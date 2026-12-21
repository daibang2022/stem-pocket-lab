import type { Lens } from '../core/lensTypes';
import type { RuntimeSnapshot } from '../core/ortSession';
import { LENSES, PLANNED_LENS_COUNT } from '../lenses/registry';
import { LensCard } from './LensCard';
import { Icon } from './Icon';

interface Props {
  runtime: RuntimeSnapshot;
  onPick: (lens: Lens) => void;
}

/** Home screen: one card per registered lens + the "+ thêm lens sau" placeholder. */
export function LensPicker({ runtime, onPick }: Props) {
  return (
    <div className="picker">
      {LENSES.map((lens) => (
        <LensCard key={lens.id} lens={lens} selected={false} runtime={runtime} onClick={() => onPick(lens)} />
      ))}
      <div className="lenscard lenscard--placeholder" aria-label="Lens dự kiến">
        <span className="lenscard__icon" aria-hidden="true">
          <Icon name="plus" size={26} />
        </span>
        <span className="lenscard__body">
          <span className="lenscard__title">Thêm lens sau</span>
          <span className="lenscard__tagline">{PLANNED_LENS_COUNT} lens còn lại trên lộ trình</span>
          <span className="lenscard__meta">CircuitLens · ChemLens · NoteLens · GeoLens …</span>
        </span>
      </div>
    </div>
  );
}
