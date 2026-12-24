import type { Command } from '../../commands/batch.ts';
import { clipGenerators } from '../../procedural/resolve.ts';
import { drumAt } from '../../project/devices/drums.ts';
import type { Clip, Note, Project } from '../../project/schema.ts';

export type NoteChange = Partial<Pick<Note, 'pitch' | 'start' | 'duration' | 'velocity'>>;

/**
 * Commands for a change made by hand to notes as they are shown (rules applied). A note that a rule
 * makes or shapes is stored as shown and locked, so the rule cannot undo the hand edit.
 */
export function editNotes(
  project: Project,
  clip: Clip,
  shown: readonly Note[],
  change: (n: Note) => NoteChange,
): Command[] {
  const { humanize } = clipGenerators(project, clip.id);
  const stored = new Map(clip.notes.map((n) => [n.id, n]));
  return shown.flatMap((n): Command[] => {
    const next = change(n);
    const same = Object.entries(next).every(([k, v]) => n[k as keyof Note] === v);
    if (same) return [];
    const own = stored.get(n.id);
    if (!own) return [{ op: 'note.add', clipId: clip.id, ...n, ...next, locked: true }];
    if (humanize?.enabled && !own.locked) {
      const { id: _, ...fields } = n;
      return [
        { op: 'note.update', clipId: clip.id, noteId: n.id, ...fields, ...next, locked: true },
      ];
    }
    return [{ op: 'note.update', clipId: clip.id, noteId: n.id, ...next }];
  });
}

/** Locks notes as they sound now, or gives them back to their rules. */
export function lockNotes(
  clip: Clip,
  shown: readonly Note[],
  locked: boolean,
  fromPattern: (id: string) => boolean,
): Command[] {
  const stored = new Set(clip.notes.map((n) => n.id));
  return shown.flatMap((n): Command[] => {
    if (!!n.locked === locked) return [];
    if (!locked && fromPattern(n.id))
      return [{ op: 'note.restore', clipId: clip.id, noteIds: [n.id] }];
    if (!stored.has(n.id)) return [{ op: 'note.add', clipId: clip.id, ...n, locked: true }];
    const { id: _, ...fields } = n;
    return [{ op: 'note.update', clipId: clip.id, noteId: n.id, ...fields, locked }];
  });
}

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const pitchName = (pitch: number): string =>
  `${NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`;
/** What the key is called on this track: a drum has its own name. */
export function keyName(project: Project, trackId: string): (pitch: number) => string {
  const drums = project.devices.some((d) => d.trackId === trackId && d.type === 'drums');
  return (pitch) => (drums && drumAt(pitch)?.short) || pitchName(pitch);
}
export const isBlackKey = (pitch: number): boolean => [1, 3, 6, 8, 10].includes(pitch % 12);
