import { useCallback, useEffect, useState } from 'react';
import { readJson, writeJson } from '../core/prefs';

export type ThemeChoice = 'system' | 'light' | 'dark';
export type EffectiveTheme = 'light' | 'dark';

/** Theme with a "system" option; the resolved value is mirrored onto <html data-theme>. */
export function useTheme(): [ThemeChoice, (choice: ThemeChoice) => void, EffectiveTheme] {
  const [choice, setChoice] = useState<ThemeChoice>(() => readJson('prefs.theme', 'system'));
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (): void => setSystemDark(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const effective: EffectiveTheme = choice === 'system' ? (systemDark ? 'dark' : 'light') : choice;
  useEffect(() => {
    document.documentElement.dataset.theme = effective;
    document.documentElement.style.colorScheme = effective;
  }, [effective]);

  const choose = useCallback((next: ThemeChoice) => {
    setChoice(next);
    writeJson('prefs.theme', next);
  }, []);
  return [choice, choose, effective];
}
