import { readJson, writeJson } from './prefs';

export interface HistoryItem {
  id: string;
  at: number;
  lensId: string;
  lensName: string;
  modeId: string;
  display: string;
  detail: string;
  /** JPEG data URL (≤ 360 px) so the item can be restored and re-run. */
  thumb: string;
  width: number;
  height: number;
}

const KEY = 'history.v1';
export const HISTORY_LIMIT = 20;

export function loadHistory(): HistoryItem[] {
  const items = readJson<HistoryItem[]>(KEY, []);
  return Array.isArray(items) ? items.slice(0, HISTORY_LIMIT) : [];
}

/** Prepends an item, keeps the newest 20 and persists (dropping oldest first if storage is full). */
export function pushHistory(item: HistoryItem): HistoryItem[] {
  const next = [item, ...loadHistory().filter((it) => it.id !== item.id)].slice(0, HISTORY_LIMIT);
  let list = next;
  while (list.length > 0 && !writeJson(KEY, list)) list = list.slice(0, -1);
  return list;
}

export function removeHistory(id: string): HistoryItem[] {
  const next = loadHistory().filter((it) => it.id !== id);
  writeJson(KEY, next);
  return next;
}

export function clearHistory(): HistoryItem[] {
  writeJson(KEY, []);
  return [];
}
