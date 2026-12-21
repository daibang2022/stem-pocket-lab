import { useEffect, useState } from 'react';
import { readJson, writeJson } from '../core/prefs';

/** useState persisted to localStorage (JSON). Falls back silently when storage is blocked. */
export function usePrefState<T>(key: string, initial: T): [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    const stored = readJson<unknown>(key, initial);
    return (stored ?? initial) as T;
  });
  useEffect(() => {
    writeJson(key, value);
  }, [key, value]);
  return [value, setValue];
}
