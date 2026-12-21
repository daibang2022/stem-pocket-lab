import { useCallback, useEffect, useState } from 'react';

export const HOME_HASH = '#/';
export const lensHash = (lensId: string): string => `#/lens/${lensId}`;
export const SELFTEST_HASH = '#/selftest';

export type Route = { kind: 'home' } | { kind: 'lens'; lensId: string } | { kind: 'selftest' };

export function parseHash(hash: string): Route {
  const match = /^#\/lens\/([\w-]+)/.exec(hash);
  if (match?.[1]) return { kind: 'lens', lensId: match[1] };
  if (hash.startsWith(SELFTEST_HASH)) return { kind: 'selftest' };
  return { kind: 'home' };
}

/** Hash routing: works on any static host, no server rewrite rules needed. */
export function useHashRoute(): [Route, (hash: string) => void] {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = (): void => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const navigate = useCallback((next: string) => {
    if (window.location.hash === next) return;
    window.location.hash = next;
  }, []);
  return [route, navigate];
}
