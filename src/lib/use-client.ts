'use client';

import { useSyncExternalStore } from 'react';

const noop = () => () => {};

/** True after hydration; false during server render and the first client pass. */
export const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);

let webgl2: boolean | null = null;
function hasWebGL2() {
  if (webgl2 === null) {
    try { webgl2 = !!document.createElement('canvas').getContext('webgl2'); } catch { webgl2 = false; }
  }
  return webgl2;
}

/** Whether this browser can run the engine. Assumed true on the server. */
export const useWebGL2 = () => useSyncExternalStore(noop, hasWebGL2, () => true);

const compactWorkspace = '(max-width: 860px)';
const compactSnapshot = () => window.matchMedia(compactWorkspace).matches;
const subscribeToWorkspace = (listener: () => void) => {
  const query = window.matchMedia(compactWorkspace);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
};

export const useCompactWorkspace = () => useSyncExternalStore(subscribeToWorkspace, compactSnapshot, () => false);
