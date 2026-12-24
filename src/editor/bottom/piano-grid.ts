import type { TimeBase } from '../../project/schema.ts';
import { PPQ, TICKS_PER_BAR, toBarBeat } from '../../project/time.ts';
import { SECOND_SNAPS, secondsGrid, TICK_SNAPS, ticksGrid } from '../timeline.ts';

/** Line distances of the piano roll in clip units, fine to coarse; null when too dense to draw. */
export type PianoGrid = {
  /** the snap grid, or the finest readable step above it */
  minor: number;
  beat: number | null;
  /** bars, or the numbered seconds */
  major: number;
  /** distance of the numbers in the ruler */
  labels: number;
  /** what one minor cell is, e.g. "1/16" */
  cell: string;
};

const MIN_CELL = 7;
const BARS = [1, 2, 4, 8, 16, 32].map((n) => n * TICKS_PER_BAR);

const nameOf = (step: number, base: TimeBase): string => {
  const known: readonly { id: string; label: string }[] =
    base === 'ticks' ? TICK_SNAPS : SECOND_SNAPS;
  const found = known.find((s) => Number(s.id) === step);
  if (found) return found.label;
  if (base === 'ticks') return `${step / TICKS_PER_BAR} bars`;
  return step < 1 ? `${Number((step * 1000).toFixed(3))} ms` : `${step} s`;
};

/** `scale` is px per clip unit; `snap` is the grid setting, 0 when off. */
export function pianoGrid(base: TimeBase, scale: number, snap: number): PianoGrid {
  const auto = base === 'ticks' ? ticksGrid(scale) : secondsGrid(scale);
  const minor = snap * scale >= MIN_CELL ? snap : Math.max(auto.minor, snap);
  const cell = nameOf(minor, base);
  if (base === 'seconds') return { minor, beat: null, major: auto.major, labels: auto.major, cell };
  const coarsest = BARS[BARS.length - 1]!;
  return {
    minor,
    beat: PPQ * scale >= MIN_CELL ? PPQ : null,
    major: BARS.find((s) => s * scale >= MIN_CELL) ?? coarsest,
    labels: [PPQ / 4, PPQ / 2, PPQ, ...BARS].find((s) => s * scale >= 44) ?? coarsest,
    cell,
  };
}

export type Label = { at: number; text: string; level: 'major' | 'beat' | 'minor' };

/** The numbers between two times: bar, bar.beat or bar.beat.sixteenth, counted from the clip start. */
export function rulerLabels(
  base: TimeBase,
  scale: number,
  step: number,
  from: number,
  to: number,
): Label[] {
  const seconds = base === 'seconds' ? secondsGrid(scale) : null;
  const labels: Label[] = [];
  for (let i = Math.max(0, Math.floor(from / step)); i * step < to; i++) {
    const at = i * step;
    if (seconds) {
      labels.push({ at, text: seconds.label(i), level: 'major' });
      continue;
    }
    const { bar, beat, sixteenth } = toBarBeat(at);
    if (sixteenth > 1) labels.push({ at, text: `${bar}.${beat}.${sixteenth}`, level: 'minor' });
    else if (beat > 1) labels.push({ at, text: `${bar}.${beat}`, level: 'beat' });
    else labels.push({ at, text: `${bar}`, level: 'major' });
  }
  return labels;
}

/** Bars, beats and cells as three strengths of line. */
export function pianoGridStyle(grid: PianoGrid, scale: number): React.CSSProperties {
  const line = (color: string, step: number) =>
    `repeating-linear-gradient(90deg, ${color} 0 1px, transparent 1px ${step * scale}px)`;
  return {
    backgroundImage: [
      line('var(--q-grid-bar)', grid.major),
      ...(grid.beat ? [line('var(--q-grid-major)', grid.beat)] : []),
      line('var(--q-grid-cell)', grid.minor),
    ].join(', '),
  };
}
