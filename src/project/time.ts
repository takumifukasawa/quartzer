/** Musical time: integer ticks at 960 per quarter note, fixed 4/4 and one tempo per project. */
export const PPQ = 960;
export const BEATS_PER_BAR = 4;
export const TICKS_PER_BAR = PPQ * BEATS_PER_BAR;
export const TICKS_PER_SIXTEENTH = PPQ / 4;

export const ticksToSeconds = (ticks: number, bpm: number): number => (ticks * 60) / (bpm * PPQ);
export const secondsToTicks = (seconds: number, bpm: number): number => (seconds * bpm * PPQ) / 60;

export type BarBeat = { bar: number; beat: number; sixteenth: number; tick: number };

/** 1-based bar, beat and sixteenth, and the ticks left over. */
export function toBarBeat(ticks: number): BarBeat {
  const t = Math.max(0, Math.floor(ticks));
  return {
    bar: Math.floor(t / TICKS_PER_BAR) + 1,
    beat: Math.floor((t % TICKS_PER_BAR) / PPQ) + 1,
    sixteenth: Math.floor((t % PPQ) / TICKS_PER_SIXTEENTH) + 1,
    tick: t % TICKS_PER_SIXTEENTH,
  };
}

export function formatBarBeat(ticks: number): string {
  const p = toBarBeat(ticks);
  return `${p.bar}.${p.beat}.${p.sixteenth}`;
}

export function formatSeconds(seconds: number): string {
  const s = Math.max(0, seconds);
  if (s < 60) return `${s.toFixed(3)} s`;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(3).padStart(6, '0')}`;
}
