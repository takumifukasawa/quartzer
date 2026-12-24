import type { Clip, HumanizeGenerator, Note } from '../project/schema.ts';
import { TICKS_PER_SIXTEENTH } from '../project/time.ts';
import { createStream } from './random.ts';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Accents, swing and random velocity / timing on the notes; locked notes come back unchanged. */
export function humanizeNotes(
  g: HumanizeGenerator,
  clip: Clip,
  notes: readonly Note[],
  projectSeed: number,
): Note[] {
  if (!g.enabled) return [...notes];
  return notes.map((n) => {
    // behind the end of a shortened clip a note is silent and has to stay so
    if (n.locked || n.start >= clip.duration) return n;
    const next = createStream(projectSeed, g.stream ?? g.id, g.seed, 'humanize', n.id);
    const velocityOffset = Math.round((next() * 2 - 1) * g.velocity);
    const timingOffset = Math.round((next() * 2 - 1) * g.timing);
    const sixteenth = Math.round(n.start / TICKS_PER_SIXTEENTH);
    const onGrid = Math.abs(n.start - sixteenth * TICKS_PER_SIXTEENTH) <= 1;
    const accent = onGrid && g.accentEvery > 0 && sixteenth % g.accentEvery === 0;
    const swing = onGrid && sixteenth % 2 === 1 ? Math.round(g.swing * TICKS_PER_SIXTEENTH) : 0;
    return {
      ...n,
      velocity: clamp(n.velocity + velocityOffset + (accent ? g.accentAmount : 0), 1, 127),
      start: clamp(n.start + timingOffset + swing, 0, Math.max(0, clip.duration - 1)),
    };
  });
}
