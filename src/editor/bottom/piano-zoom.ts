import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useWheelZoom } from '../kit/wheel-zoom.ts';

/** 1 shows the whole clip */
export const PIANO_ZOOM = { min: 0.1, max: 128 };
/** free space right of the clip when all of it is shown */
const MARGIN = 16;

export type PianoZoom = {
  zoom: number;
  /** px per clip unit */
  scale: number;
  /** px between the keys and the right edge */
  visible: number;
  /** zooms around the middle of what is visible */
  zoomTo: (zoom: number) => void;
  /** puts the times `from` to `to` in view */
  show: (from: number, to: number) => void;
};

/** The horizontal scale of the piano roll. What is under the pointer stays there. */
export function usePianoZoom(
  scroller: RefObject<HTMLElement | null>,
  duration: number,
  keysWidth: number,
): PianoZoom {
  const [zoom, setZoom] = useState(1);
  const [viewport, setViewport] = useState(800);
  // the wheel can turn several times before the next render
  const wanted = useRef(1);
  const anchor = useRef<{ time: number; x: number } | null>(null);
  const visible = Math.max(200, viewport - keysWidth);
  const fit = (visible - MARGIN) / duration;
  const scale = fit * zoom;

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setViewport(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, [scroller]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && anchor.current) el.scrollTo({ left: anchor.current.time * scale - anchor.current.x });
    anchor.current = null;
    // the browser reports a scroll one frame late: the bar would be drawn at the old place first
    el?.dispatchEvent(new Event('scroll'));
  }, [scroller, scale]);

  /** `time` comes to lie `x` px right of the keys */
  const place = (next: number, time: number, x: number) => {
    const z = Math.min(PIANO_ZOOM.max, Math.max(PIANO_ZOOM.min, next));
    wanted.current = z;
    if (z === zoom) {
      scroller.current?.scrollTo({ left: time * scale - x });
      return;
    }
    anchor.current = { time, x };
    setZoom(z);
  };
  const around = (next: number, x: number) =>
    place(next, ((scroller.current?.scrollLeft ?? 0) + x) / scale, x);

  useWheelZoom(scroller, (factor, clientX) => {
    const left = scroller.current?.getBoundingClientRect().left ?? 0;
    around(wanted.current * factor, Math.max(0, clientX - left - keysWidth));
  });

  return {
    zoom,
    scale,
    visible,
    zoomTo: (z) => around(z, visible / 2),
    show: (from, to) => place(visible / (to - from) / fit, from, 0),
  };
}
