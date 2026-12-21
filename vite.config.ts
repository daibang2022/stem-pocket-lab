import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// onnxruntime-web ships two flavours per entry point:
//   *.bundle.min.mjs  → WASM binary inlined as base64 inside the JS chunk
//   *.min.mjs         → WASM fetched as separate files via `env.wasm.wasmPaths`
// We opt into the external flavour so the big JS chunk stays small and the
// .wasm files are cached independently (see scripts/sync-ort-wasm.mjs).
const ORT_EXTERN_WASM = 'onnxruntime-web-use-extern-wasm';

export default defineConfig({
  plugins: [react()],
  resolve: {
    conditions: [ORT_EXTERN_WASM],
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    // onnxruntime-web is ~1 MB even minified; it is lazy-loaded so the warning is noise here.
    chunkSizeWarningLimit: 1200,
  },
  server: {
    port: 5173,
    strictPort: false,
  },
  preview: {
    port: 4173,
    strictPort: false,
  },
});
