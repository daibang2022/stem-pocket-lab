// Test double for src/core/ortLoader.ts — no WASM, no network.
export const state = {
  webgpu: true,
  loaded: new Set(),
  fellBack: false,
  create: null, // (buffer, options) => Promise<session>
  createCalls: [],
};

export function supportsWebGpu() {
  return state.webgpu;
}

export function isRuntimeLoaded(backend) {
  return state.loaded.has(backend);
}

export function markWasmFallback() {
  state.fellBack = true;
  state.loaded.add('wasm');
}

export function getOrt(backend) {
  state.loaded.add(backend);
  return Promise.resolve({
    env: { wasm: {} },
    InferenceSession: {
      create: (buffer, options) => {
        state.createCalls.push({ backend, options });
        return state.create(buffer, options);
      },
    },
  });
}

export function reset() {
  state.loaded.clear();
  state.fellBack = false;
  state.createCalls.length = 0;
  state.create = null;
}
