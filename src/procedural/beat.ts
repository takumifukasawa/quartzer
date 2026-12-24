import type { BeatGenerator, Clip, Note } from '../project/schema.ts';
import { DRUM_PIECES, type DrumPiece } from '../project/devices/drums.ts';
import { TICKS_PER_BAR, TICKS_PER_SIXTEENTH } from '../project/time.ts';
import { FILLS, GROOVES, HITS, type Lines } from './beat-grooves.ts';
import { createStream } from './random.ts';

const STEPS = 16;
/** velocity up or down at random */
const LOOSE = 7;

/** Notes of the rule are named by their place in 32nds and their sound. */
const noteId = (place: number, piece: DrumPiece): string => `beat-${place}-${piece}`;
export const isBeatNote = (id: string): boolean => /^beat-\d+-[A-Za-z]+$/.test(id);

const pitchOf = new Map<DrumPiece, number>(DRUM_PIECES.map((p) => [p.id, p.pitches[0]]));

/**
 * The notes of the rule. Those that are stored in the clip (edited or locked by hand) or silenced
 * are left out, so work by hand survives another seed.
 */
export function beatNotes(g: BeatGenerator, clip: Clip, projectSeed: number): Note[] {
  if (!g.enabled || clip.timeBase !== 'ticks') return [];
  const kept = new Set([...clip.notes.map((n) => n.id), ...g.silenced]);
  const groove = GROOVES[g.style];
  const stream = (...keys: (string | number)[]) =>
    createStream(projectSeed, g.stream ?? g.id, g.seed, 'beat', ...keys);
  const bars = Math.ceil(clip.duration / TICKS_PER_BAR);
  const wholeBars = Math.floor(clip.duration / TICKS_PER_BAR);
  const notes: Note[] = [];

  const add = (step: number, half: 0 | 1, piece: DrumPiece, velocity: number) => {
    const id = noteId(step * 2 + half, piece);
    // the second sixteenth of a pair is late, and what lies between moves along
    const place = (step % 2) * 2 + half;
    const late = [0, 0.5, 1, 0.5][place]! * g.swing * TICKS_PER_SIXTEENTH;
    const start = Math.round((step + half / 2) * TICKS_PER_SIXTEENTH + late);
    if (kept.has(id) || start >= clip.duration) return;
    notes.push({
      id,
      pitch: pitchOf.get(piece)!,
      start,
      duration: half ? TICKS_PER_SIXTEENTH / 2 : TICKS_PER_SIXTEENTH,
      velocity: Math.min(127, Math.max(1, Math.round(velocity))),
    });
  };

  /** the letter as a velocity, or null for silence */
  const hit = (letter: string | undefined, bar: number, ...keys: (string | number)[]) => {
    const found = HITS[letter ?? ''];
    if (!found) return null;
    const [chance, velocity] = found;
    // a bar takes the draws of the first round of the groove, unless it is to differ here
    const own = stream('own', bar, ...keys);
    const next = own() < g.change ? own : stream('all', ...keys);
    const heard = chance === 1 || next() < Math.min(1, chance * 2 * g.density);
    return heard ? velocity + (next() * 2 - 1) * LOOSE : null;
  };

  for (let bar = 0; bar < bars; bar++) {
    const filled = g.fillEvery > 0 && (bar + 1) % g.fillEvery === 0;
    const fill: Lines = filled ? FILLS[Math.floor(stream('fill', bar)() * FILLS.length)]! : {};
    const fillFrom = STEPS - Math.max(0, ...Object.values(fill).map((l) => l.length));
    // the crash answers the fill before it; the first bar follows the last one in a loop
    const crash =
      g.fillEvery > 0 && bar % g.fillEvery === 0 && (bar > 0 || wholeBars % g.fillEvery === 0);
    for (let s = 0; s < STEPS; s++) {
      const step = bar * STEPS + s;
      // the letter at this step, and the step within the round of the line
      const at = (line: string | undefined) => line?.[step % line.length];
      const round = (line: string | undefined) => step % (line?.length ?? STEPS);
      if (filled && s >= fillFrom) {
        for (const [piece, line] of Object.entries(fill) as [DrumPiece, string][]) {
          const v = hit(line[s - fillFrom], bar, 'fill', s, piece);
          if (v !== null) add(step, 0, piece, v);
        }
        // the kick goes on, and so do the strokes the style stands on
        for (const [piece, line] of Object.entries(groove.lines) as [DrumPiece, string][]) {
          if (piece !== 'kick' && at(line) !== 'X') continue;
          // the fill has this sound here already
          if ((fill[piece]?.[s - fillFrom] ?? '.') !== '.') continue;
          const v = hit(at(line), bar, round(line), piece);
          if (v !== null) add(step, 0, piece, v);
        }
        continue;
      }
      const sounding = new Map<DrumPiece, number>();
      for (const [piece, line] of Object.entries(groove.lines) as [DrumPiece, string][]) {
        const v = hit(at(line), bar, round(line), piece);
        if (v !== null) sounding.set(piece, v);
      }
      if (crash && s === 0) sounding.set('crash', 100);
      // one pair of cymbals: open, or covered by the crash
      if (sounding.has('openHat') || sounding.has('crash')) sounding.delete('closedHat');
      for (const [piece, v] of sounding) add(step, 0, piece, v);
      const roll = sounding.has('closedHat')
        ? hit(at(groove.rolls), bar, round(groove.rolls), 'roll')
        : null;
      if (roll !== null) add(step, 1, 'closedHat', roll * 0.8);
    }
  }
  return notes;
}
