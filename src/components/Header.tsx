import type { RuntimeSnapshot } from '../core/ortSession';
import { assetUrl } from '../core/paths';
import type { EffectiveTheme, ThemeChoice } from '../hooks/useTheme';
import { Button } from './ui';
import { Icon } from './Icon';

interface Props {
  theme: ThemeChoice;
  effectiveTheme: EffectiveTheme;
  onTheme: (theme: ThemeChoice) => void;
  runtime: RuntimeSnapshot;
  onOpenSettings: () => void;
  onHome: () => void;
}

const THEME_ORDER: ThemeChoice[] = ['system', 'light', 'dark'];
const THEME_LABEL: Record<ThemeChoice, string> = { system: 'Hệ thống', light: 'Sáng', dark: 'Tối' };
const THEME_ICON: Record<ThemeChoice, string> = { system: 'monitor', light: 'sun', dark: 'moon' };

export function Header({ theme, effectiveTheme, onTheme, runtime, onOpenSettings, onHome }: Props) {
  const nextTheme = THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length];
  return (
    <header className="header">
      <button type="button" className="brand" onClick={onHome} aria-label="STEM Pocket Lab — về trang chủ">
        <img src={assetUrl('icons/icon-192.png')} alt="" width="36" height="36" />
        <span className="brand__text">
          <strong>STEM Pocket Lab</strong>
          <small>AI chạy 100% trên thiết bị</small>
        </span>
      </button>
      <div className="header__actions">
        <span className="backend-chip" title="Backend đang chạy suy luận ONNX" data-testid="backend-chip">
          <Icon name="cpu" size={16} />
          {runtime.backend === 'webgpu' ? 'WebGPU' : 'WASM'}
        </span>
        <Button size="sm" variant="ghost" icon={THEME_ICON[theme]} aria-label={`Giao diện: ${THEME_LABEL[theme]} — nhấn để đổi`} onClick={() => onTheme(nextTheme)} data-effective={effectiveTheme}>
          <span className="header__theme-label">{THEME_LABEL[theme]}</span>
        </Button>
        <Button size="sm" variant="ghost" icon="settings" aria-label="Cài đặt" onClick={onOpenSettings} />
      </div>
    </header>
  );
}
