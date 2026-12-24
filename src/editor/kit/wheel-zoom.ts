import { type RefObject, useEffect, useRef } from 'react';

/** ⌘, Ctrl or ⌥ + wheel, and a pinch on a trackpad, as a factor and the place under the pointer. */
export function useWheelZoom(
  scroller: RefObject<HTMLElement | null>,
  onZoom: (factor: number, clientX: number) => void,
): void {
  const latest = useRef(onZoom);
  useEffect(() => {
    latest.current = onZoom;
  });
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.metaKey && !e.ctrlKey && !e.altKey) return;
      e.preventDefault();
      latest.current(Math.exp(-e.deltaY * 0.005), e.clientX);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [scroller]);
}
