import { useCallback, useEffect, useRef, useState } from 'react';
import { NumberField } from '../kit/index.tsx';
import type { Command } from '../../commands/batch.ts';
import { projectEndSeconds } from '../../procedural/resolve.ts';
import type { Clip } from '../../project/schema.ts';
import { secondsToTicks, ticksToSeconds, TICKS_PER_BAR } from '../../project/time.ts';
import { secondsToWholeTicks, useApp, useProject, useView } from '../app.ts';
import { type DragMove, startDrag } from '../kit/drag.ts';
import { Button, Select } from '../kit/index.tsx';
import { Playhead } from '../Playhead.tsx';
import {
  freeStart,
  gridStyle,
  SECOND_SNAPS,
  secondsGrid,
  snapTicks,
  TICK_SNAPS,
  ticksGrid,
} from '../timeline.ts';
import { ClipView } from './ClipView.tsx';
import { Ruler } from './Ruler.tsx';
import { TrackHeader } from './TrackHeader.tsx';

export const ZOOM = { min: 4, max: 4000 };
const clampZoom = (z: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, z));

export function Arrange() {
  const { session, view } = useApp();
  const project = useProject();
  const v = useView((x) => x);
  const scroller = useRef<HTMLDivElement>(null);
  const lanes = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState(800);
  const { bpm } = project.tempo;
  const { zoom } = v;

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setViewport(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const end = Math.max(projectEndSeconds(project), ticksToSeconds(project.loop.end, bpm));
  const width = Math.max(viewport, (end + (v.time === 'bars' ? 8 : 1)) * zoom);
  const unitPx = v.time === 'bars' ? ticksToSeconds(1, bpm) * zoom : zoom;
  const grid = v.time === 'bars' ? ticksGrid(unitPx) : secondsGrid(unitPx);

  /** zooms around a point, so what is under it stays there */
  const zoomAt = useCallback(
    (next: number, clientX?: number) => {
      const el = scroller.current;
      if (!el) return;
      const old = view.get().zoom;
      const z = clampZoom(next);
      const x = clientX === undefined ? 0 : clientX - el.getBoundingClientRect().left;
      const seconds = (el.scrollLeft + x) / old;
      view.set({ zoom: z });
      requestAnimationFrame(() => {
        el.scrollLeft = seconds * z - x;
      });
    },
    [view],
  );
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.metaKey && !e.ctrlKey) return;
      e.preventDefault();
      zoomAt(view.get().zoom * Math.exp(-e.deltaY * 0.005), e.clientX);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [view, zoomAt]);

  const addClip = (trackId: string, at: number) => {
    const bars = view.get().time === 'bars';
    const start = freeStart(project, trackId, at);
    const before = new Set(project.clips.map((c) => c.id));
    const ok = session.run('Add clip', [
      {
        op: 'clip.add',
        trackId,
        start,
        ...(bars
          ? { timeBase: 'ticks' as const, duration: TICKS_PER_BAR }
          : { timeBase: 'seconds' as const, duration: 0.5 }),
      },
    ]);
    const added = session.current().clips.find((c) => !before.has(c.id));
    if (ok && added) view.set({ trackId, clipId: added.id, noteIds: [], tab: 'notes' });
  };

  const dragClip = (e: React.PointerEvent, clip: Clip, resize: boolean) => {
    const copy = e.altKey && !resize;
    const rows = [...(lanes.current?.querySelectorAll<HTMLElement>('[data-lane]') ?? [])];
    const commands = ({ dx, event }: DragMove): Command[] => {
      const free = event.metaKey || event.ctrlKey;
      if (resize) {
        const length =
          clip.timeBase === 'ticks' ? clip.duration : secondsToTicks(clip.duration, bpm);
        const raw = clip.start + length + secondsToTicks(dx / zoom, bpm);
        const to = snapTicks(raw, view.get(), bpm, free);
        const ticks = Math.max(clip.timeBase === 'ticks' ? 30 : 1, to - clip.start);
        const duration =
          clip.timeBase === 'ticks'
            ? ticks
            : Math.max(0.005, Number(ticksToSeconds(ticks, bpm).toFixed(3)));
        return duration === clip.duration ? [] : [{ op: 'clip.update', clipId: clip.id, duration }];
      }
      const start = snapTicks(clip.start + secondsToTicks(dx / zoom, bpm), view.get(), bpm, free);
      const over = rows.find((r) => {
        const box = r.getBoundingClientRect();
        return event.clientY >= box.top && event.clientY < box.bottom;
      });
      const trackId = over?.dataset.lane ?? clip.trackId;
      if (copy) return [{ op: 'clip.duplicate', clipId: clip.id, start, trackId }];
      return start === clip.start && trackId === clip.trackId
        ? []
        : [{ op: 'clip.update', clipId: clip.id, start, trackId }];
    };
    startDrag(e, {
      move: (m) => session.preview(commands(m)),
      end: (last) => {
        if (!last) return session.dropPreview();
        const label = resize ? 'Resize clip' : copy ? 'Copy clip' : 'Move clip';
        const before = new Set(session.get().project.clips.map((c) => c.id));
        session.run(label, commands(last));
        const p = session.current();
        const now = copy
          ? p.clips.find((c) => !before.has(c.id))
          : p.clips.find((c) => c.id === clip.id);
        if (now) view.set({ clipId: now.id, trackId: now.trackId });
      },
    });
  };

  const onLaneDown = (e: React.PointerEvent, trackId: string) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    const id = target.closest<HTMLElement>('[data-clip]')?.dataset.clip;
    const clip = project.clips.find((c) => c.id === id);
    if (!clip) {
      view.set({ trackId, clipId: null, noteIds: [] });
      return;
    }
    if (v.clipId !== clip.id)
      view.set({
        trackId,
        clipId: clip.id,
        noteIds: [],
        ...(v.tab === 'mixer' ? {} : { tab: 'notes' }),
      });
    // Delete and Duplicate now mean the clip, not notes selected in it before
    else if (v.noteIds.length) view.set({ noteIds: [] });
    dragClip(e, clip, target.dataset.edge !== undefined);
  };

  return (
    <section className="arrange" aria-label="Arrangement">
      <div className="arrange-tools">
        <Button
          onClick={() => {
            const before = new Set(project.tracks.map((t) => t.id));
            session.run('Add track', [
              { op: 'track.add', name: `Track ${project.tracks.length + 1}` },
            ]);
            const added = session.current().tracks.find((t) => !before.has(t.id));
            if (added) view.set({ trackId: added.id, clipId: null, noteIds: [] });
          }}
        >
          Add track
        </Button>
        <Button
          disabled={!v.trackId}
          tip="Add a clip at the start position (or double-click in a track)"
          onClick={() => v.trackId && addClip(v.trackId, snapTicks(v.cursor, v, bpm))}
        >
          Add clip
        </Button>
        <span className="spacer" />
        <Select
          label="Grid"
          items={v.time === 'bars' ? TICK_SNAPS : SECOND_SNAPS}
          value={String(v.time === 'bars' ? v.snapTicks : v.snapSeconds)}
          onChange={(id) =>
            view.set(v.time === 'bars' ? { snapTicks: Number(id) } : { snapSeconds: Number(id) })
          }
        />
        <div className="field-zoom">
          <NumberField
            label="Zoom"
            typed={false}
            value={zoom}
            spec={{ ...ZOOM, step: 1, snap: 10, precision: 0, scale: 'log', unit: 'px/s' }}
            onChange={(z) => zoomAt(z)}
            tip="Zoom (⌘ + wheel)"
          />
        </div>
        <Button
          tip="Show the whole project"
          onClick={() => {
            view.set({ zoom: clampZoom((viewport - 24) / Math.max(0.1, end)) });
            if (scroller.current) scroller.current.scrollLeft = 0;
          }}
        >
          Fit
        </Button>
      </div>
      <div className="arrange-body">
        <div className="track-headers">
          {project.tracks.map((t, i) => (
            <TrackHeader key={t.id} track={t} number={i + 1} />
          ))}
        </div>
        <div className="arrange-scroll" ref={scroller}>
          <Ruler zoom={zoom} width={width} grid={grid} unitPx={unitPx} />
          <div className="lanes" ref={lanes} style={{ width, ...gridStyle(grid, unitPx) }}>
            {project.tracks.map((t) => (
              <div
                key={t.id}
                className="lane"
                data-lane={t.id}
                data-testid={`lane-${t.id}`}
                data-selected={v.trackId === t.id || undefined}
                onPointerDown={(e) => onLaneDown(e, t.id)}
                onDoubleClick={(e) => {
                  if ((e.target as HTMLElement).closest('[data-clip]')) return;
                  const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
                  const raw = secondsToWholeTicks(x / zoom, bpm);
                  const step =
                    v.time === 'bars' ? TICKS_PER_BAR : Math.round(secondsToTicks(0.1, bpm));
                  addClip(t.id, Math.floor(raw / step) * step);
                }}
              >
                {project.clips
                  .filter((c) => c.trackId === t.id)
                  .map((c) => (
                    <ClipView
                      key={c.id}
                      project={project}
                      clip={c}
                      zoom={zoom}
                      color={t.color}
                      selected={v.clipId === c.id}
                    />
                  ))}
              </div>
            ))}
          </div>
          {project.loop.enabled && (
            <div
              className="loop-shade"
              style={{
                left: ticksToSeconds(project.loop.start, bpm) * zoom,
                width: ticksToSeconds(project.loop.end - project.loop.start, bpm) * zoom,
              }}
            />
          )}
          <Playhead toPx={(s) => s * zoom} />
        </div>
        {project.tracks.length === 0 && (
          <p className="empty">No tracks yet. Press “Add track”, then “Add clip”.</p>
        )}
      </div>
    </section>
  );
}
