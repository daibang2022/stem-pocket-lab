import { useSyncExternalStore } from 'react';
import { getRuntimeSnapshot, subscribeRuntime } from '../core/ortSession';

/** Live view of the ONNX runtime: backend, loaded models, download progress. */
export function useRuntime() {
  return useSyncExternalStore(subscribeRuntime, getRuntimeSnapshot, getRuntimeSnapshot);
}
