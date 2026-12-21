import type { CSSProperties } from 'react';
import { BAND_COLORS } from '../../lenses/resistorConfig';
import { decodeBands, type Orientation, type ResistorParams, type ResistorRaw } from '../../lenses/resistorDecode';
import { Button, Field, SelectField } from '../ui';
import type { PanelProps } from './panelTypes';

/** Manual crop controls + hand-editable band colours (the model's assumptions are never hidden). */
export function ResistorPanel({ params, update, result }: PanelProps) {
  const p = params as unknown as ResistorParams;
  const raw = result?.raw as ResistorRaw | undefined;
  const auto = raw && raw.bandProbs.length ? decodeBands(raw, { ...p, manual: null }) : null;
  const manual = p.manual && p.manual.length >= 4 ? p.manual : null;
  const shown = manual ?? (auto?.bands.map((band) => band.index) ?? []);
  const count = shown.length || 4;
  const setBand = (index: number, color: number): void => {
    const next = Array.from({ length: count }, (_, k) => shown[k] ?? 0);
    next[index] = color;
    update({ manual: next });
  };

  return (
    <>
      <SelectField
        label="Chiều đọc vạch"
        value={p.orientation}
        options={[
          { value: 'auto', label: 'Tự động (so hai chiều đọc)' },
          { value: 'normal', label: 'Giữ nguyên chiều ảnh' },
          { value: 'reversed', label: 'Luôn lật gương dải crop' },
        ]}
        onChange={(value) => update({ orientation: value as Orientation })}
        hint="Tự động đọc cả dải crop và ảnh lật gương của nó, rồi chọn mã màu hợp lệ hơn. Chỉnh tay khi kết quả vẫn sai chiều."
      />
      <Field label={`Độ rộng dải crop: ${p.widthScale.toFixed(2)}×`} hint="Tăng nếu crop cắt mất thân, giảm nếu dính nền. Xem hình nhỏ ở góc ảnh.">
        <input type="range" min="0.6" max="1.6" step="0.05" value={p.widthScale} onChange={(event) => update({ widthScale: Number(event.target.value) })} />
      </Field>
      <fieldset className="band-editor">
        <legend>Vạch màu{manual ? ' (đã chỉnh tay)' : auto ? ' (theo model) — nhấn để sửa' : ''}</legend>
        {!manual && !auto && <p className="field__hint">Thêm ảnh để model đọc vạch trước; sau đó có thể sửa tay từng vạch.</p>}
        {(manual || auto) && (
          <>
            <div className="band-editor__row">
              {Array.from({ length: count }, (_, index) => {
                const color = shown[index] ?? 0;
                return (
                  <label key={index} className="band-editor__item">
                    <span className="band-editor__swatch" style={{ background: BAND_COLORS[color].hex } as CSSProperties} aria-hidden="true" />
                    <select className="select" value={color} aria-label={`Vạch thứ ${index + 1}`} onChange={(event) => setBand(index, Number(event.target.value))}>
                      {BAND_COLORS.map((entry, colorIndex) => (
                        <option key={colorIndex} value={colorIndex}>
                          {entry.vi}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })}
            </div>
            <div className="band-editor__actions">
              <Button size="sm" disabled={!manual} onClick={() => update({ manual: null })}>
                Dùng lại kết quả model
              </Button>
              <Button size="sm" onClick={() => update({ manual: count === 4 ? [...shown, 1] : shown.slice(0, 4) })}>
                {count === 4 ? 'Đổi sang 5 vạch' : 'Đổi về 4 vạch'}
              </Button>
            </div>
          </>
        )}
      </fieldset>
    </>
  );
}
