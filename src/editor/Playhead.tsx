import { useEffect, useRef } from 'react';
import { useApp } from './app.ts';

/** The line of the current position. It moves outside React, once per frame. */
export function Playhead({ toPx }: { toPx: (seconds: number) => number | null }) {
  const app = useApp();
  const ref = useRef<HTMLDivElement>(null);
  const convert = useRef(toPx);
  useEffect(() => {
    convert.current = toPx;
  });
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      const x = convert.current(app.position());
      const el = ref.current;
      if (el) {
        el.style.visibility = x === null ? 'hidden' : 'visible';
        if (x !== null) el.style.transform = `translateX(${x}px)`;
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [app]);
  return <div ref={ref} className="playhead" data-testid="playhead" />;
}
