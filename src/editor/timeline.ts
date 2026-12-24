import { type Project, type TimeBase } from '../project/schema.ts';
import { PPQ, secondsToTicks, ticksToSeconds, TICKS_PER_BAR } from '../project/time.ts';
import type { ViewState } from './store/view.ts';

export const TICK_SNAPS = [
  { id: '3840', label: '1 bar' },
  { id: '1920', label: '1/2' },
  { id: '960', label: '1/4' },
  { id: '480', label: '1/8' },
  { id: '240', label: '1/16' },
  { id: '120', label: '1/32' },
  { id: '320', label: '1/8 T' },
  { id: '160', label: '1/16 T' },
  { id: '0', label: 'Off' },
] as const;
export const SECOND_SNAPS = [
  { id: '1', label: '1 s' },
  { id: '0.1', label: '100 ms' },
  { id: '0.05', label: '50 ms' },
  { id: '0.01', label: '10 ms' },
  { id: '0.001', label: '1 ms' },
  { id: '0', label: 'Off' },
] as const;

export const snapTo = (v: number, step: number): number =>
  step > 0 ? Number((Math.round(v / step) * step).toFixed(6)) : v;

/** A position on the arrangement in whole ticks, on the grid of the time display. */
export function snapTicks(ticks: number, view: ViewState, bpm: number, free = false): number {
  const t =
    view.time === 'bars'
      ? snapTo(ticks, free ? 0 : view.snapTicks)
      : secondsToTicks(snapTo(ticksToSeconds(ticks, bpm), free ? 0 : view.snapSeconds), bpm);
  return Math.max(0, Math.round(t));
}

/** A time inside a clip, in its base: whole ticks, or seconds to 0.1 ms. */
export function snapClipTime(v: number, base: TimeBase, view: ViewState, free = false): number {
  if (base === 'ticks') return Math.round(snapTo(v, free ? 0 : view.snapTicks));
  return Number(snapTo(v, free ? 0 : view.snapSeconds).toFixed(4));
}

export type Grid = { minor: number; major: number; label: (index: number) => string };
const SECOND_STEPS = [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 5, 10, 30, 60];

const secondLabel = (s: number, step: number) =>
  step < 1 && s < 1 ? `${Math.round(s * 1000)} ms` : `${Number(s.toFixed(3))} s`;

/** Lines `minor` and `major` units apart, far enough from each other to read. */
export function secondsGrid(pxPerSecond: number): Grid {
  const major = SECOND_STEPS.find((s) => s * pxPerSecond >= 64) ?? 60;
  const minor = SECOND_STEPS.find((s) => s * pxPerSecond >= 10 && s <= major) ?? major;
  return { minor, major, label: (i) => secondLabel(i * major, major) };
}
export function ticksGrid(pxPerTick: number): Grid {
  const steps = [PPQ / 8, PPQ / 4, PPQ / 2, PPQ, TICKS_PER_BAR];
  const bars = [1, 2, 4, 8, 16, 32].map((n) => n * TICKS_PER_BAR);
  const minor = [...steps, ...bars.slice(1)].find((s) => s * pxPerTick >= 9) ?? TICKS_PER_BAR * 32;
  const major = [PPQ, ...bars].find((s) => s * pxPerTick >= 48) ?? TICKS_PER_BAR * 32;
  return {
    minor,
    major,
    label: (i) => {
      const ticks = i * major;
      const bar = Math.floor(ticks / TICKS_PER_BAR) + 1;
      const beat = Math.floor((ticks % TICKS_PER_BAR) / PPQ) + 1;
      return beat === 1 ? `${bar}` : `${bar}.${beat}`;
    },
  };
}

/** The grid lines as a background: `scale` is px per grid unit. */
export function gridStyle(grid: Grid, scale: number): React.CSSProperties {
  const line = (color: string, step: number) =>
    `repeating-linear-gradient(90deg, ${color} 0 1px, transparent 1px ${step * scale}px)`;
  return {
    backgroundImage: `${line('var(--q-grid-major)', grid.major)}, ${line('var(--q-grid)', grid.minor)}`,
  };
}

/** The first free place on a track at or after `from`, in ticks. */
export function freeStart(project: Project, trackId: string, from: number): number {
  const { bpm } = project.tempo;
  let start = from;
  const clips = project.clips
    .filter((c) => c.trackId === trackId)
    .map((c) => ({
      start: c.start,
      end:
        c.start +
        (c.timeBase === 'ticks' ? c.duration : Math.ceil(secondsToTicks(c.duration, bpm))),
    }))
    .sort((a, b) => a.start - b.start);
  for (const c of clips) if (start >= c.start && start < c.end) start = c.end;
  return start;
}
