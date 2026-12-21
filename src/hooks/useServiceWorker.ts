import { useCallback, useEffect, useRef, useState } from 'react';
import { assetUrl } from '../core/paths';

export interface ServiceWorkerState {
  updateReady: boolean;
  refresh: () => void;
}

/** Registers the service worker in production builds only (never against the dev server). */
export function useServiceWorker(): ServiceWorkerState {
  const [updateReady, setUpdateReady] = useState(false);
  const registration = useRef<ServiceWorkerRegistration | undefined>(undefined);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    // The browser also checks for SW updates on navigation, i.e. possibly before this code runs.
    const announceIfWaiting = (sw: ServiceWorkerRegistration): void => {
      if (sw.waiting && navigator.serviceWorker.controller) setUpdateReady(true);
    };
    let hadController = Boolean(navigator.serviceWorker.controller);
    const onControllerChange = (): void => {
      // Only a *new* worker taking over should reload; flip after the first claim so later updates still reload.
      if (!hadController) {
        hadController = true;
        return;
      }
      window.location.reload();
    };
    (async () => {
      try {
        // The script URL carries the ORT version so a runtime upgrade never reuses a stale WASM cache.
        const ortVersion = (await fetch(assetUrl('ort/VERSION.txt')).then((r) => r.text()).catch(() => '')).trim();
        const sw = await navigator.serviceWorker.register(`${assetUrl('sw.js')}?v=${encodeURIComponent(ortVersion)}`);
        registration.current = sw;
        announceIfWaiting(sw);
        sw.addEventListener('updatefound', () => {
          const worker = sw.installing;
          worker?.addEventListener('statechange', () => announceIfWaiting(sw));
        });
        navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
      } catch {
        // SW unavailable (e.g. embedded preview) — the app works fine without it
      }
    })();
    return () => navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
  }, []);

  const refresh = useCallback(() => {
    const waiting = registration.current?.waiting;
    if (waiting) waiting.postMessage({ type: 'SKIP_WAITING' });
    else window.location.reload();
  }, []);
  return { updateReady, refresh };
}
