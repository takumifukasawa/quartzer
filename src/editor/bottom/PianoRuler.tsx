import { type RefObject, useEffect, useState } from 'react';
import type { Clip } from '../../project/schema.ts';
import { secondsToTicks } from '../../project/time.ts';
import { useApp, useProject, useView } from '../app.ts';
import { startDrag } from '../kit/drag.ts';
import { snapClipTime } from '../timeline.ts';
import { type PianoGrid, rulerLabels } from './piano-grid.ts';
import type { PianoZoom } from './piano-zoom.ts';

type Scroller = RefObject<HTMLElement | null>;

function useScrollLeft(scroller: Scroller): number {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const read = () => setLeft(el.scrollLeft);
    el.addEventListener('scroll', read, { passive: true });
    return () => el.removeEventListener('scroll', read);
  }, [scroller]);
  return left;
}

/** Bars and beats of the clip above its notes. Only the numbers near the view are drawn. */
export function PianoRuler(p: {
  clip: Clip;
  grid: PianoGrid;
  zoom: PianoZoom;
  scroller: Scroller;
  keysWidth: number;
}) {
  const app = useApp();
  const { bpm } = useProject().tempo;
  const v = useView((x) => x);
  const left = useScrollLeft(p.scroller);
  const { clip, grid } = p;
  const { scale, visible } = p.zoom;
  const width = clip.duration * scale;
  const labels = rulerLabels(
    clip.timeBase,
    scale,
    grid.labels,
    (left - visible) / scale,
    Math.min(clip.duration, (left + visible * 2) / scale),
  );
  return (
    <div className="piano-ruler" style={{ width: p.keysWidth + width }}>
      <span
        className="piano-cell"
        style={{ width: p.keysWidth }}
        title={`One cell of the grid is ${grid.cell}`}
        data-testid="piano-cell"
      >
        {grid.cell}
      </span>
      <div
        className="piano-ruler-labels"
        data-testid="piano-ruler"
        title="Click to set where playback starts"
        style={{ width }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
          const time = snapClipTime(x / scale, clip.timeBase, v, e.metaKey || e.ctrlKey);
          app.seek(clip.start + (clip.timeBase === 'ticks' ? time : secondsToTicks(time, bpm)));
        }}
      >
        {labels.map((l) => (
          <span key={l.at} data-level={l.level} style={{ left: l.at * scale }}>
            {l.text}
          </span>
        ))}
      </div>
    </div>
  );
}

/** The whole clip in small: drag the bar to scroll, its ends to zoom. */
export function PianoNavigator({
  duration,
  zoom,
  scroller,
  keysWidth,
}: {
  duration: number;
  zoom: PianoZoom;
  scroller: Scroller;
  keysWidth: number;
}) {
  const left = useScrollLeft(scroller);
  const from = Math.min(duration, left / zoom.scale);
  const to = Math.min(duration, from + zoom.visible / zoom.scale);

  const drag = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const edge = (e.target as HTMLElement).dataset.edge;
    const perPx = duration / (e.currentTarget.parentElement as HTMLElement).clientWidth;
    const least = duration / 1000;
    startDrag(e, {
      threshold: 1,
      move: ({ dx }) => {
        const by = dx * perPx;
        if (edge === 'start') zoom.show(Math.max(0, Math.min(to - least, from + by)), to);
        else if (edge === 'end')
          zoom.show(from, Math.min(duration, Math.max(from + least, to + by)));
        else if (scroller.current) scroller.current.scrollLeft = (from + by) * zoom.scale;
      },
      end: (_, cancelled) => {
        if (cancelled) zoom.show(from, to);
      },
    });
  };
  return (
    <div className="piano-navigator" style={{ paddingLeft: keysWidth }}>
      <div>
        <div
          className="piano-window"
          data-testid="piano-window"
          title="Drag to scroll, drag an end to zoom, double-click to show the whole clip"
          style={{
            left: `${(from / duration) * 100}%`,
            width: `${((to - from) / duration) * 100}%`,
          }}
          onPointerDown={drag}
          onDoubleClick={() => zoom.zoomTo(1)}
        >
          <i data-edge="start" />
          <i data-edge="end" />
        </div>
      </div>
    </div>
  );
}
