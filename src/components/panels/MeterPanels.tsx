import type { GaugeParams } from '../../lenses/meterGauge';
import type { MeniscusParams } from '../../lenses/meterMeniscus';
import { SCALES, type ScaleId, type VernierParams } from '../../lenses/vernier';
import { Field, NumberField, SelectField, Toggle } from '../ui';
import type { PanelProps } from './panelTypes';

/** Gauge: user supplies the scale (min, max, unit) → needle angle becomes a real value. */
export function GaugePanel({ params, update }: PanelProps) {
  const p = params as unknown as GaugeParams;
  return (
    <>
      <div className="fields-row">
        <NumberField label="Giá trị vạch nhỏ nhất" value={p.minVal} onChange={(value) => update({ minVal: value })} step="any" />
        <NumberField label="Giá trị vạch lớn nhất" value={p.maxVal} onChange={(value) => update({ maxVal: value })} step="any" />
      </div>
      <Field label="Đơn vị" hint="Nhập đúng đơn vị in trên mặt đồng hồ.">
        <input className="input" value={p.unit} onChange={(event) => update({ unit: event.target.value })} placeholder="bar" />
      </Field>
      <SelectField
        label="Cách đọc vị trí kim"
        value={p.mode}
        options={[
          { value: 'auto', label: 'Tự động (theo loại mặt đo)' },
          { value: 'angle', label: 'Theo góc quét' },
          { value: 'linear', label: 'Theo chiều dài (mặt thẳng)' },
        ]}
        onChange={(value) => update({ mode: value })}
        hint="Chỉnh nếu model nhận sai loại mặt đo."
      />
    </>
  );
}

/** Meniscus: values of the two highlighted reference marks. */
export function MeniscusPanel({ params, update }: PanelProps) {
  const p = params as unknown as MeniscusParams;
  return (
    <>
      <div className="fields-row">
        <NumberField label="Giá trị mốc dưới" value={p.vLow} onChange={(value) => update({ vLow: value })} step="any" />
        <NumberField label="Giá trị mốc trên" value={p.vHigh} onChange={(value) => update({ vHigh: value })} step="any" />
      </div>
      <Field label="Đơn vị" hint="Mốc dưới/trên là hai vạch chia được đánh dấu trên ảnh.">
        <input className="input" value={p.unit} onChange={(event) => update({ unit: event.target.value })} placeholder="mL" />
      </Field>
    </>
  );
}

/** Vernier: optional manual override of the detected instrument type. */
export function VernierPanel({ params, update }: PanelProps) {
  const p = params as unknown as VernierParams;
  return (
    <SelectField
      label="Loại thước"
      value={p.scaleMode}
      options={[{ value: 'auto', label: 'Tự động (theo model)' }, ...SCALES.map((scale) => ({ value: scale.id, label: scale.label }))]}
      onChange={(value) => update({ scaleMode: value as ScaleId | 'auto' })}
      hint="Loại thước quyết định độ chia và giới hạn đo."
    />
  );
}

export function DocPanel({ params, update }: PanelProps) {
  const p = params as unknown as { dewarp: boolean; clean: boolean };
  return (
    <>
      <Toggle label="Nắn phẳng trang giấy" checked={p.dewarp} onChange={(checked) => update({ dewarp: checked })} hint="Dựng lại trang cong theo lưới biến hình của model." />
      <Toggle label="Làm sạch nền (khử bóng đổ) (Beta)" checked={p.clean} onChange={(checked) => update({ clean: checked })} hint="Nhân hệ số chiếu sáng để nền trắng đều hơn. Có thể chậm hơn một chút. Model còn mới — kiểm tra lại kết quả." />
    </>
  );
}
