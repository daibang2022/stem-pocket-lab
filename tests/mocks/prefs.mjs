// Test double for src/core/prefs.ts — an in-memory store instead of localStorage.
export const store = new Map();

export function readJson(key, fallback) {
  if (!store.has(key)) return fallback;
  try {
    return JSON.parse(store.get(key));
  } catch {
    return fallback;
  }
}

export function writeJson(key, value) {
  store.set(key, JSON.stringify(value));
  return true;
}

export function removeKey(key) {
  store.delete(key);
}

export function reset() {
  store.clear();
}
