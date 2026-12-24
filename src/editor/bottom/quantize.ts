import type { Command } from '../../commands/batch.ts';
import type { Clip, Note, Project } from '../../project/schema.ts';
import { editNotes } from './note-edits.ts';

/**
 * Moves the starts of the notes towards the grid; `strength` 1 puts them on it. A note whose line
 * is the end of the clip stays, because there it would be silent.
 */
export function quantizeNotes(
  project: Project,
  clip: Clip,
  notes: readonly Note[],
  grid: number,
  strength: number,
): Command[] {
  if (grid <= 0) return [];
  return editNotes(project, clip, notes, (n) => {
    const line = Math.round(n.start / grid) * grid;
    if (line >= clip.duration) return {};
    const start = n.start + (line - n.start) * strength;
    return { start: clip.timeBase === 'ticks' ? Math.round(start) : Number(start.toFixed(4)) };
  });
}
