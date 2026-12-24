import { useState } from 'react';
import { ticksToSeconds } from '../../project/time.ts';
import { secondsToWholeTicks, useApp, useProject, useView } from '../app.ts';
import { startDrag } from '../kit/drag.ts';
import type { Grid } from '../timeline.ts';
import { snapTicks } from '../timeline.ts';

type Edge = 'start' | 'end' | 'move' | 'new';

/** Time labels (click to set the start position) and the loop range above them. */
export function Ruler({
  zoom,
  width,
  grid,
  unitPx,
}: {
  zoom: number;
  width: number;
  grid: Grid;
  /** px per grid unit */
  unitPx: number;
}) {
  const app = useApp();
  const { session, view } = app;
  const project = useProject();
  const cursor = useView((v) => v.cursor);
  const [active, setActive] = useState(false);
  const { bpm } = project.tempo;
  const { loop } = project;
  const px = (ticks: number) => ticksToSeconds(ticks, bpm) * zoom;
  const ticksAt = (clientX: number, el: Element, free: boolean) => {
    const x = clientX - el.getBoundingClientRect().left;
    return snapTicks(secondsToWholeTicks(Math.max(0, x) / zoom, bpm), view.get(), bpm, free);
  };

  const dragLoop = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const strip = e.currentTarget;
    const edge = ((e.target as HTMLElement).dataset.loop as Edge | undefined) ?? 'new';
    const from = ticksAt(e.clientX, strip, false);
    const rangeAt = (event: PointerEvent) => {
      const at = ticksAt(event.clientX, strip, event.metaKey || event.ctrlKey);
      if (edge === 'new') return { start: Math.min(from, at), end: Math.max(from, at) };
      if (edge === 'start') return { start: Math.min(at, loop.end - 1), end: loop.end };
      if (edge === 'end') return { start: loop.start, end: Math.max(at, loop.start + 1) };
      const start = Math.max(0, loop.start + at - from);
      return { start, end: start + loop.end - loop.start };
    };
    const commands = (event: PointerEvent) => {
      const r = rangeAt(event);
      return r.end > r.start ? [{ op: 'loop.set' as const, enabled: true, ...r }] : [];
    };
    setActive(true);
    startDrag(e, {
      move: ({ event }) => session.preview(commands(event)),
      end: (last) => {
        setActive(false);
        if (last) session.run('Loop range', commands(last.event));
        else session.dropPreview();
      },
    });
  };

  const count = Math.ceil(width / (grid.major * unitPx));
  return (
    <div className="ruler" style={{ width }}>
      <div
        className="loop-strip"
        data-testid="loop-strip"
        title="Drag to set the loop range"
        onPointerDown={dragLoop}
      >
        <div
          className="loop-range"
          data-loop="move"
          data-on={loop.enabled || undefined}
          data-active={active || undefined}
          style={{ left: px(loop.start), width: px(loop.end) - px(loop.start) }}
        >
          <i data-loop="start" />
          <i data-loop="end" />
        </div>
      </div>
      <div
        className="ruler-labels"
        data-testid="ruler"
        title="Click to set where playback starts"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const el = e.currentTarget;
          app.seek(ticksAt(e.clientX, el, e.metaKey));
        }}
      >
        {Array.from({ length: count }, (_, i) => (
          <span key={i} style={{ left: i * grid.major * unitPx }}>
            {grid.label(i)}
          </span>
        ))}
        <i className="cursor-mark" style={{ left: px(cursor) }} />
      </div>
    </div>
  );
}
