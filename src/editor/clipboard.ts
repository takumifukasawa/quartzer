import type { Command } from '../commands/batch.ts';
import { type ClipGenerators, clipGenerators, resolveClipNotes } from '../procedural/resolve.ts';
import { beatRules } from '../project/beat-rules.ts';
import {
  type BeatGenerator,
  type Clip,
  type HumanizeGenerator,
  humanizeRules,
  type Note,
  type PatternGenerator,
  patternRules,
  type TimeBase,
} from '../project/schema.ts';
import { secondsToTicks, ticksToSeconds } from '../project/time.ts';
import type { Session } from './store/session.ts';
import type { Store, ViewState } from './store/view.ts';
import { freeStart } from './timeline.ts';

type Held =
  | { kind: 'notes'; base: TimeBase; bpm: number; notes: readonly Note[] }
  | { kind: 'clip'; clip: Clip; rules: ClipGenerators };

/** What copy, cut and paste mean: the selected notes in the piano roll, otherwise the clip. */
export type Clipboard = {
  /** false when nothing is selected */
  copy: () => boolean;
  cut: () => boolean;
  /** at the start position; false when there is nothing to paste or no place for it */
  paste: () => boolean;
};

const convert = (v: number, from: TimeBase, to: TimeBase, bpm: number): number => {
  if (from === to) return v;
  return to === 'ticks' ? secondsToTicks(v, bpm) : ticksToSeconds(v, bpm);
};

/** The notes in the time base of `clip`, the first one at `at`. */
function placeNotes(held: Held & { kind: 'notes' }, clip: Clip, at: number): Omit<Note, 'id'>[] {
  const first = Math.min(...held.notes.map((n) => n.start));
  const seconds = clip.timeBase === 'seconds';
  const tidy = (v: number) => (seconds ? Number(v.toFixed(4)) : Math.round(v));
  const to = (v: number) => convert(v, held.base, clip.timeBase, held.bpm);
  return held.notes.map((n) => ({
    pitch: n.pitch,
    velocity: n.velocity,
    start: tidy(at + to(n.start - first)),
    duration: Math.max(seconds ? 0.001 : 1, tidy(to(n.duration))),
  }));
}

const pick = <T extends object, K extends keyof T>(from: T, keys: readonly K[]): Pick<T, K> =>
  Object.fromEntries(keys.map((k) => [k, from[k]])) as Pick<T, K>;
const PATTERN_KEYS = Object.keys(patternRules) as (keyof typeof patternRules)[];
const BEAT_KEYS = Object.keys(beatRules) as (keyof typeof beatRules)[];
const HUMANIZE_KEYS = Object.keys(humanizeRules) as (keyof typeof humanizeRules)[];

/** A clip as it was copied, with its rules; the original may be gone by now. */
function clipCommands(
  { clip, rules: { pattern, beat, humanize } }: Held & { kind: 'clip' },
  to: { id: string; trackId: string; start: number },
): Command[] {
  const { id: clipId } = to;
  const content = pick(clip, ['name', 'timeBase', 'duration', 'notes']);
  const commands: Command[] = [{ op: 'clip.add', ...content, ...to }];
  /** the fields every rule has, under a new id and with the random numbers of the original */
  const common = (g: PatternGenerator | BeatGenerator | HumanizeGenerator) => ({
    id: `gen_${crypto.randomUUID()}`,
    clipId,
    seed: g.seed,
    stream: g.stream ?? g.id,
  });
  const add = (
    g: PatternGenerator | BeatGenerator | HumanizeGenerator,
    command: Command & { id: string },
  ) => {
    commands.push(command);
    if (!g.enabled)
      commands.push({ op: 'generator.update', generatorId: command.id, enabled: false });
  };
  if (pattern)
    add(pattern, { op: 'pattern.add', ...pick(pattern, PATTERN_KEYS), ...common(pattern) });
  if (beat) add(beat, { op: 'beat.add', ...pick(beat, BEAT_KEYS), ...common(beat) });
  if (humanize)
    add(humanize, { op: 'humanize.add', ...pick(humanize, HUMANIZE_KEYS), ...common(humanize) });
  return commands;
}

/** Lives in the window, not in the system clipboard: notes and clips mean nothing elsewhere. */
export function createClipboard(session: Session, view: Store<ViewState>): Clipboard {
  let held: Held | null = null;
  /** the last pasted notes, so that pasting again goes on after them */
  let last: { clipId: string; cursor: number; ids: readonly string[]; end: number } | null = null;

  const selection = () => {
    const project = session.current();
    const { clipId, noteIds, tab } = view.get();
    const clip = project.clips.find((c) => c.id === clipId);
    if (!clip) return null;
    const notes =
      tab === 'notes' ? resolveClipNotes(project, clip).filter((n) => noteIds.includes(n.id)) : [];
    return { project, clip, notes };
  };

  const copy = () => {
    const s = selection();
    if (!s) return false;
    last = null;
    held = s.notes.length
      ? { kind: 'notes', base: s.clip.timeBase, bpm: s.project.tempo.bpm, notes: s.notes }
      : { kind: 'clip', clip: s.clip, rules: clipGenerators(s.project, s.clip.id) };
    return true;
  };

  const pasteNotes = (from: Held & { kind: 'notes' }) => {
    const { cursor, clipId, snapTicks } = view.get();
    const project = session.current();
    const clip = project.clips.find((c) => c.id === clipId);
    if (!clip) return false;
    const inside = convert(cursor - clip.start, 'ticks', clip.timeBase, project.tempo.bpm);
    let at = inside >= 0 && inside < clip.duration ? inside : 0;
    const again =
      last?.clipId === clip.id &&
      last.cursor === cursor &&
      last.ids.some((id) => clip.notes.some((n) => n.id === id));
    if (again && last) at = last.end;
    const notes = placeNotes(from, clip, at);
    const before = new Set(clip.notes.map((n) => n.id));
    if (
      !session.run(
        'Paste notes',
        notes.map((n) => ({ op: 'note.add', clipId: clip.id, ...n })),
      )
    )
      return true;
    const now = session.current().clips.find((c) => c.id === clip.id);
    const ids = now?.notes.filter((n) => !before.has(n.id)).map((n) => n.id) ?? [];
    const length = Math.max(...notes.map((n) => n.start + n.duration)) - at;
    const step = clip.timeBase === 'ticks' ? snapTicks || 1 : 0;
    const end = at + (step ? Math.ceil(length / step) * step : length);
    last = { clipId: clip.id, cursor, ids, end };
    view.set({ noteIds: ids, tab: 'notes' });
    return true;
  };

  const pasteClip = (from: Held & { kind: 'clip' }) => {
    const project = session.current();
    const { trackId, cursor } = view.get();
    if (!trackId) return false;
    const id = `clp_${crypto.randomUUID()}`;
    const start = freeStart(project, trackId, cursor);
    if (session.run('Paste clip', clipCommands(from, { id, trackId, start })))
      view.set({ clipId: id, noteIds: [] });
    return true;
  };

  return {
    copy,
    cut: () => {
      const s = selection();
      if (!s || !copy()) return false;
      const { clip } = s;
      if (s.notes.length)
        session.run('Cut notes', [
          { op: 'note.remove', clipId: clip.id, noteIds: s.notes.map((n) => n.id) },
        ]);
      else session.run('Cut clip', [{ op: 'clip.remove', clipId: clip.id }]);
      view.set({ noteIds: [] });
      return true;
    },
    paste: () => {
      if (!held) return false;
      return held.kind === 'notes' ? pasteNotes(held) : pasteClip(held);
    },
  };
}
