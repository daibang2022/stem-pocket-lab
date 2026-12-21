// Test double for src/core/binaryStore.ts — no Cache API, no network.
export const state = {
  offline: true,
  fetchModel: null, // (spec, onProgress) => Promise<{ buffer, fromCache }>
  fetchCount: 0,
};

export function isOfflineStoreEnabled() {
  return state.offline;
}

export async function setOfflineStoreEnabled(enabled) {
  state.offline = enabled;
}

export async function clearOfflineStore() {
  state.offline = false;
}

export async function fetchModel(spec, onProgress) {
  state.fetchCount += 1;
  if (state.fetchModel) return state.fetchModel(spec, onProgress);
  onProgress?.(spec.bytes, spec.bytes, false);
  return { buffer: new ArrayBuffer(spec.bytes), fromCache: false };
}

export function reset() {
  state.offline = true;
  state.fetchModel = null;
  state.fetchCount = 0;
}
