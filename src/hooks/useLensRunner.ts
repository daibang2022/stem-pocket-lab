import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { AnyMode, LensResult, RunContext } from '../core/lensTypes';
import { ModelRunner } from '../core/infer';
import { ensureRuntime, getSession, getRuntimeSnapshot, subscribeRuntime } from '../core/ortSession';

export type RunStatus = 'idle' | 'loading' | 'running' | 'done' | 'error';

export interface RunnerState {
  status: RunStatus;
  result: LensResult<any> | null;
  error: string | null;
}

const imageIds = new WeakMap<HTMLCanvasElement, number>();
let nextImageId = 1;
const imageKey = (image: HTMLCanvasElement | null): string => {
  if (!image) return 'none';
  let id = imageIds.get(image);
  if (id === undefined) {
    id = nextImageId++;
    imageIds.set(image, id);
  }
  return String(id);
};

/** Lets React paint the busy state before WASM inference blocks the main thread. */
const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Runs a lens mode on an image. Re-runs automatically when the image, the mode
 * or an inference-affecting param changes; any other param change only
 * re-decodes the cached model outputs (instant, no inference).
 */
export function useLensRunner(mode: AnyMode, params: unknown, image: HTMLCanvasElement | null, debug: boolean) {
  const [state, setState] = useState<RunnerState>({ status: 'idle', result: null, error: null });
  /** Increments after every *completed inference* (not on re-decode) — used to log history entries. */
  const [runId, setRunId] = useState(0);
  const rawRef = useRef<unknown>(null);
  const tokenRef = useRef(0);
  const keyRef = useRef('');
  // Subscribed so a backend switch (WASM ↔ WebGPU) re-runs instead of relabelling an old result.
  const backend = useSyncExternalStore(subscribeRuntime, getRuntimeSnapshot, getRuntimeSnapshot).backend;

  const decodeContext = useCallback(() => {
    const runtime = getRuntimeSnapshot();
    return { image: image as HTMLCanvasElement, debug, stats: { backend: runtime.backend, loadedModels: runtime.models.length, loadedBytes: runtime.totalBytes } };
  }, [image, debug]);

  const redecode = useCallback(() => {
    const raw = rawRef.current;
    if (raw === null || raw === undefined || !image) return;
    try {
      setState({ status: 'done', result: mode.decode(raw, params, decodeContext()), error: null });
    } catch (error) {
      setState((s) => ({ ...s, status: 'error', error: messageOf(error) }));
    }
  }, [mode, params, image, decodeContext]);

  const run = useCallback(async () => {
    if (!image) {
      rawRef.current = null;
      setState({ status: 'idle', result: null, error: null });
      return;
    }
    const token = ++tokenRef.current;
    setState((s) => ({ status: s.result ? 'running' : 'loading', result: s.result, error: null }));
    await nextFrame();
    if (token !== tokenRef.current) return;
    try {
      // The runtime (first run only) is fetched with byte progress shown under the mode's model.
      const ort = await ensureRuntime(mode.model);
      if (token !== tokenRef.current) return;
      const ctx: RunContext = { image, ort, runner: new ModelRunner(getSession), debug };
      const raw = await mode.run(ctx, params);
      if (token !== tokenRef.current) return;
      rawRef.current = raw;
      setState({ status: 'done', result: mode.decode(raw, params, decodeContext()), error: null });
      setRunId((id) => id + 1);
    } catch (error) {
      if (token === tokenRef.current) setState((s) => ({ status: 'error', result: s.result, error: messageOf(error) }));
    }
  }, [mode, params, image, debug, decodeContext]);

  useEffect(() => {
    const record = (params ?? {}) as Record<string, unknown>;
    const inferKey = JSON.stringify((mode.inferKeys ?? []).map((k) => [k, record[k]]));
    // `backend` is part of the key: switching WASM ↔ WebGPU must re-run, not relabel an old result.
    const key = `${imageKey(image)}|${mode.id}|${backend}|${inferKey}`;
    if (key !== keyRef.current) {
      const previous = keyRef.current ? keyRef.current.split('|') : null;
      const parts = key.split('|');
      keyRef.current = key;
      // A different image, mode or backend must never show the previous reading.
      if (!previous || previous[0] !== parts[0] || previous[1] !== parts[1] || previous[2] !== parts[2]) {
        tokenRef.current += 1;
        rawRef.current = null;
        setState({ status: 'loading', result: null, error: null });
      }
      void run();
    } else {
      redecode();
    }
  }, [run, redecode, params, mode, image, backend]);

  // A run still in flight when the page unmounts must not write its result back.
  useEffect(
    () => () => {
      tokenRef.current += 1;
      keyRef.current = ''; // a remount (StrictMode) must start a fresh run, not re-decode nothing
    },
    [],
  );

  return { ...state, runId, rerun: run };
}

export type Runner = ReturnType<typeof useLensRunner>;
