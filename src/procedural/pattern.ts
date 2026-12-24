import { type Clip, type Note, type PatternGenerator, SCALES } from '../project/schema.ts';
import { createStream } from './random.ts';

export const patternNoteId = (step: number): string => `step-${step}`;
export const patternStepOf = (noteId: string): number | null => {
  const m = /^step-(\d+)$/.exec(noteId);
  return m ? Number(m[1]) : null;
};

/**
 * The notes of the rule. A step whose note is stored in the clip (edited or locked by hand) or is
 * excluded gives none, so work by hand survives another seed.
 */
export function patternNotes(g: PatternGenerator, clip: Clip, projectSeed: number): Note[] {
  if (!g.enabled || clip.timeBase !== 'ticks') return [];
  const stored = new Set(clip.notes.map((n) => n.id));
  const excluded = new Set(g.excluded);
  const scale = SCALES[g.scale];
  const notes: Note[] = [];
  for (let step = 0; step * g.step < clip.duration; step++) {
    const id = patternNoteId(step);
    if (stored.has(id) || excluded.has(step)) continue;
    const next = createStream(projectSeed, g.stream ?? g.id, g.seed, 'pattern', step);
    // draw all three every time: changing the density keeps the pitches of the notes that stay
    const chance = next();
    const degree = Math.floor(next() * g.range);
    const velocity = g.velocityMin + Math.round(next() * (g.velocityMax - g.velocityMin));
    if (chance >= g.density) continue;
    const octave = Math.floor(degree / scale.length);
    const pitch = g.root + octave * 12 + (scale[degree % scale.length] ?? 0);
    if (pitch > 127) continue;
    notes.push({
      id,
      pitch,
      start: step * g.step,
      duration: Math.max(1, Math.round(g.step * g.gate)),
      velocity,
    });
  }
  return notes;
}
