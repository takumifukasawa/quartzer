import { original } from 'immer';
import { z } from 'zod';
import { isBeatNote } from '../procedural/beat.ts';
import { patternStepOf } from '../procedural/pattern.ts';
import { clipGenerators } from '../procedural/resolve.ts';
import {
  zClipTime,
  zId,
  zName,
  zNote,
  zPitch,
  zTick,
  zTimeBase,
  zVelocity,
} from '../project/schema.ts';
import { secondsToTicks } from '../project/time.ts';
import { assign, command, CommandError, find, type ProjectDraft, removeWhere } from './define.ts';

const newNote = zNote.extend({ id: zId.optional() });
const noteFields = zNote.omit({ id: true }).partial();

type Notes = ProjectDraft['clips'][number]['notes'];
/** Searches the array behind the draft: a draft makes an object of every note it is asked for. */
function findNote(notes: Notes, id: string): Notes[number] | undefined {
  return notes[(original(notes) ?? notes).findIndex((n) => n.id === id)];
}

export const clipCommands = {
  'clip.add': command({
    description:
      'Add a clip to a track, optionally with notes. Use timeBase "seconds" for SFX and "ticks" for music.',
    args: z.strictObject({
      id: zId.optional(),
      trackId: zId,
      name: zName.optional(),
      start: zTick,
      timeBase: zTimeBase,
      duration: zClipTime,
      notes: z.array(newNote).optional(),
    }),
    apply: (d, a, ctx) => {
      const track = find(d, 'tracks', a.trackId);
      d.clips.push({
        id: ctx.newId('clp', a.id),
        trackId: a.trackId,
        name: a.name ?? track.name,
        start: a.start,
        timeBase: a.timeBase,
        duration: a.duration,
        notes: (a.notes ?? []).map((n) => ({ ...n, id: ctx.newId('n', n.id) })),
      });
    },
  }),
  'clip.update': command({
    description: 'Rename, move or resize a clip. Notes past a shorter end stay but are silent.',
    args: z.strictObject({
      clipId: zId,
      trackId: zId.optional(),
      name: zName.optional(),
      start: zTick.optional(),
      duration: zClipTime.optional(),
    }),
    apply: (d, { clipId, ...given }) => assign(find(d, 'clips', clipId), given),
  }),
  'clip.duplicate': command({
    description:
      'Copy a clip with its notes and rules; it sounds the same. Without a start the copy follows the original.',
    args: z.strictObject({
      clipId: zId,
      id: zId.optional(),
      start: zTick.optional(),
      trackId: zId.optional(),
    }),
    apply: (d, a, ctx) => {
      const clip = find(d, 'clips', a.clipId);
      const id = ctx.newId('clp', a.id);
      const length =
        clip.timeBase === 'ticks'
          ? clip.duration
          : Math.ceil(secondsToTicks(clip.duration, d.tempo.bpm));
      d.clips.push({
        ...clip,
        id,
        trackId: a.trackId ?? clip.trackId,
        start: a.start ?? clip.start + length,
        notes: clip.notes.map((n) => ({ ...n })),
      });
      const { pattern, beat, humanize } = clipGenerators(d, clip.id);
      if (pattern)
        d.generators.push({
          ...pattern,
          excluded: [...pattern.excluded],
          id: ctx.newId('gen'),
          stream: pattern.stream ?? pattern.id,
          clipId: id,
        });
      if (beat)
        d.generators.push({
          ...beat,
          silenced: [...beat.silenced],
          id: ctx.newId('gen'),
          stream: beat.stream ?? beat.id,
          clipId: id,
        });
      if (humanize)
        d.generators.push({
          ...humanize,
          id: ctx.newId('gen'),
          stream: humanize.stream ?? humanize.id,
          clipId: id,
        });
    },
  }),
  'clip.remove': command({
    description: 'Remove a clip with its notes and rules.',
    args: z.strictObject({ clipId: zId }),
    apply: (d, { clipId }) => {
      find(d, 'clips', clipId);
      removeWhere(d.clips, (c) => c.id === clipId);
      removeWhere(d.generators, (g) => g.type !== 'variation' && g.clipId === clipId);
    },
  }),
  'note.add': command({
    description:
      "Add a note to a clip, in the clip's time base. With the id of a generated note (step-<n>, beat-<n>-<sound>) it takes that note's place.",
    args: z.strictObject({
      clipId: zId,
      id: zId.optional(),
      pitch: zPitch,
      start: zClipTime,
      duration: zClipTime,
      velocity: zVelocity,
      locked: z.boolean().optional(),
    }),
    apply: (d, { clipId, id, ...note }, ctx) => {
      find(d, 'clips', clipId).notes.push({ ...note, id: ctx.newId('n', id) });
    },
  }),
  'note.update': command({
    description: 'Change a stored note.',
    args: noteFields.extend({ clipId: zId, noteId: zId }),
    apply: (d, { clipId, noteId, ...given }) => {
      const note = findNote(find(d, 'clips', clipId).notes, noteId);
      if (!note)
        throw new CommandError(
          'unknown-id',
          `note "${noteId}" is not stored in clip "${clipId}"; add it with note.add to override a generated note`,
          noteId,
        );
      assign(note, given);
    },
  }),
  'note.restore': command({
    description:
      'Give generated notes (step-<n>, beat-<n>-<sound>) back to their rule: drops the hand edit or the exclusion.',
    args: z.strictObject({ clipId: zId, noteIds: z.array(zId).min(1) }),
    apply: (d, a) => {
      const clip = find(d, 'clips', a.clipId);
      const { pattern, beat } = clipGenerators(d, clip.id);
      const steps = a.noteIds.map((id) => {
        if (beat && isBeatNote(id)) return null;
        const step = patternStepOf(id);
        if (step === null || !pattern)
          throw new CommandError('conflict', `note "${id}" does not come from a rule`, id);
        return step;
      });
      removeWhere(clip.notes, (n) => a.noteIds.includes(n.id));
      if (pattern) removeWhere(pattern.excluded, (step) => steps.includes(step));
      if (beat) removeWhere(beat.silenced, (id) => a.noteIds.includes(id));
    },
  }),
  'note.remove': command({
    description:
      'Remove notes. A generated note (step-<n>, beat-<n>-<sound>) is excluded from its rule.',
    args: z.strictObject({ clipId: zId, noteIds: z.array(zId).min(1) }),
    apply: (d, a) => {
      const clip = find(d, 'clips', a.clipId);
      const { pattern, beat } = clipGenerators(d, clip.id);
      const ids = new Set(a.noteIds);
      const stored = new Set(clip.notes.map((n) => n.id));
      for (const id of ids) {
        const step = patternStepOf(id);
        const fromBeat = !!beat && isBeatNote(id);
        if (!stored.has(id) && !fromBeat && (step === null || !pattern))
          throw new CommandError('unknown-id', `note "${id}" is not in clip "${clip.id}"`, id);
        if (step !== null && pattern && !pattern.excluded.includes(step))
          pattern.excluded.push(step);
        if (fromBeat && !beat.silenced.includes(id)) beat.silenced.push(id);
      }
      clip.notes = clip.notes.filter((n) => !ids.has(n.id));
    },
  }),
};
