import { useEffect, useRef } from 'react';

/**
 * Android's back button (apps/mobile). Open layers take it first, newest first: a
 * menu, a dialog, the search, the full player, Reorder mode. When none is open, the
 * base handler (App) goes back like the app's own back button. Returns false when
 * nothing took it, and the phone then moves the app to the background.
 */
type Handler = () => boolean;

const layers: Handler[] = [];
let base: Handler = () => false;

export function handleBack(): boolean {
  for (let i = layers.length - 1; i >= 0; i--) if (layers[i]!()) return true;
  return base();
}

export function setBaseBack(h: Handler): () => void {
  base = h;
  return () => {
    if (base === h) base = () => false;
  };
}

/** While mounted and active, back calls onBack (it closes this layer). */
export function useBackLayer(onBack: (() => void) | undefined, active = true): void {
  const ref = useRef(onBack);
  ref.current = onBack;
  useEffect(() => {
    if (!active) return;
    // A layer that can't be closed (a blocking dialog) still takes back, so the page under it doesn't move.
    const h: Handler = () => (ref.current?.(), true);
    layers.push(h);
    return () => {
      const i = layers.lastIndexOf(h);
      if (i >= 0) layers.splice(i, 1);
    };
  }, [active]);
}
