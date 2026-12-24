import type { Command } from '../../commands/batch.ts';
import type { Player } from '../../engine/live/player.ts';
import { clipDurationSeconds, clipGenerators } from '../../procedural/resolve.ts';
import type { Clip, Project } from '../../project/schema.ts';
import { secondsToTicks, TICKS_PER_BAR, ticksToSeconds } from '../../project/time.ts';
import type { Session } from '../store/session.ts';
import { createStore, type Store, type ViewState } from '../store/view.ts';

/** a note played by hand, in ticks of the song; `end` is null while the key is down */
type Take = {
  id: string;
  pitch: number;
  velocity: number;
  start: number;
  end: number | null;
  /** when the key went down, ms */
  pressed: number;
};
export type RecorderState = { recording: boolean };
const idle: RecorderState = { recording: false };
export type Recorder = {
  store: Pick<Store<RecorderState>, 'get' | 'subscribe'>;
  /** from here on the notes of the track are kept; `from` in ticks */
  start: (trackId: string, from: number) => void;
  /** `at` is the time of the key press, ms as in `performance.now()` */
  noteOn: (trackId: string, pitch: number, velocity: number, at: number) => void;
  noteOff: (trackId: string, pitch: number, at: number) => void;
  /** the track that is recorded, or null */
  track: () => string | null;
  /** keeps what was played as one undo step, if anything; call it before the sound stops */
  finish: () => boolean;
};

/** a note this much before the start was meant for it; earlier ones are practice */
const EARLY = 240;
const SHORTEST = 30;

type Span = { clip: Clip; start: number; end: number };
const spansOf = (project: Project, trackId: string): Span[] =>
  project.clips
    .filter((c) => c.trackId === trackId)
    .map((clip) => ({
      clip,
      start: clip.start,
      end:
        clip.start +
        Math.ceil(secondsToTicks(clipDurationSeconds(project, clip), project.tempo.bpm) - 1e-6),
    }))
    .sort((a, b) => a.start - b.start);

type Played = Omit<Take, 'end' | 'pressed'> & { end: number };

/**
 * The notes as commands. A note goes into the clip under it; what lies between clips goes into a
 * new clip of whole bars, as far as its neighbours leave room. `newId` names the clip of a gap.
 */
export function takeCommands(
  project: Project,
  trackId: string,
  takes: readonly Played[],
  newId: (gap: number) => string,
): { commands: Command[]; clipId: string | null } {
  const spans = spansOf(project, trackId);
  const commands: Command[] = [];
  const gaps = new Map<number, Played[]>();
  let clipId: string | null = null;
  for (const t of takes) {
    const under = spans.findLast((s) => t.start >= s.start && t.start < s.end);
    if (!under) {
      const gap = spans.filter((s) => s.start <= t.start).length;
      gaps.set(gap, [...(gaps.get(gap) ?? []), t]);
      continue;
    }
    const { clip } = under;
    const { bpm } = project.tempo;
    const time = (ticks: number) =>
      clip.timeBase === 'ticks' ? ticks : Number(ticksToSeconds(ticks, bpm).toFixed(4));
    clipId = clip.id;
    commands.push({
      op: 'note.add',
      clipId,
      id: t.id,
      pitch: t.pitch,
      velocity: t.velocity,
      start: time(t.start - clip.start),
      duration: time(t.end - t.start),
      // as it was played, whatever the rules of the clip do
      ...(clipGenerators(project, clip.id).humanize ? { locked: true } : {}),
    });
  }
  for (const [gap, notes] of gaps) {
    const first = Math.min(...notes.map((n) => n.start));
    const last = Math.max(...notes.map((n) => n.start));
    const before = Math.max(0, ...spans.filter((s) => s.start <= first).map((s) => s.end));
    const after = spans[gap]?.start ?? Infinity;
    const start = Math.max(before, Math.floor(first / TICKS_PER_BAR) * TICKS_PER_BAR);
    const bars = Math.ceil(Math.max(last + 1, ...notes.map((n) => n.end)) / TICKS_PER_BAR);
    const end = Math.min(after, bars * TICKS_PER_BAR);
    clipId = newId(gap);
    commands.push({
      op: 'clip.add',
      id: clipId,
      trackId,
      start,
      timeBase: 'ticks',
      duration: end - start,
      notes: notes.map((n) => ({
        id: n.id,
        pitch: n.pitch,
        velocity: n.velocity,
        start: n.start - start,
        duration: n.end - n.start,
      })),
    });
  }
  return { commands, clipId };
}

/**
 * Keeps the notes that are played by hand. While it runs they are a draft of the project, so a
 * loop plays them from its next round on.
 */
export function createRecorder(
  session: Session,
  view: Store<ViewState>,
  player: Pick<Player, 'songTime' | 'countingIn'>,
): Recorder {
  const store = createStore<RecorderState>(idle);
  let track = '';
  let from = 0;
  let takes: Take[] = [];
  let clipIds = new Map<number, string>();
  let last = 0;

  /** song position in ticks at a time of the page, or null before the sound has started */
  const ticksAt = (at: number): number | null => {
    const seconds = player.songTime(Math.max(0, performance.now() - at) / 1000);
    if (seconds === null) return null;
    last = Math.round(secondsToTicks(seconds, session.current().tempo.bpm));
    return last;
  };
  const release = (t: Take, at: number) => {
    const now = ticksAt(at) ?? last;
    const { loop, tempo } = session.current();
    const held = secondsToTicks((at - t.pressed) / 1000, tempo.bpm);
    // the loop came round while the key was down: the note ends with the loop
    const wrapped = loop.enabled && t.start < loop.end && held > now - t.start + EARLY;
    t.end = Math.max(t.start + SHORTEST, wrapped ? loop.end : now);
  };
  const result = () => {
    const done = takes.flatMap(({ pressed: _, end, ...t }) =>
      end === null ? [] : [{ ...t, end }],
    );
    return takeCommands(session.get().project, track, done, (gap) => {
      const id = clipIds.get(gap) ?? `clp_${crypto.randomUUID()}`;
      clipIds.set(gap, id);
      return id;
    });
  };

  // another edit confirmed meanwhile has dropped the draft: the notes stay to be heard
  session.subscribe(() => {
    if (!store.get().recording || session.get().draft) return;
    if (takes.some((t) => t.end !== null)) session.preview(result().commands);
  });

  return {
    store,
    track: () => (store.get().recording ? track : null),
    start: (trackId, start) => {
      track = trackId;
      from = start;
      last = start;
      takes = [];
      clipIds = new Map();
      store.set({ recording: true });
    },
    noteOn: (trackId, pitch, velocity, at) => {
      if (!store.get().recording || trackId !== track) return;
      const now = ticksAt(at);
      if (now === null || (player.countingIn() && now < from - EARLY)) return;
      const { loop } = session.current();
      // a loop comes back to what lies before the start position
      const first = loop.enabled && !player.countingIn() ? Math.min(from, loop.start) : from;
      takes.push({
        id: `n_${crypto.randomUUID()}`,
        pitch,
        velocity,
        start: Math.max(first, now),
        end: null,
        pressed: at,
      });
    },
    noteOff: (trackId, pitch, at) => {
      if (!store.get().recording || trackId !== track) return;
      const held = takes.filter((t) => t.pitch === pitch && t.end === null);
      if (!held.length) return;
      for (const t of held) release(t, at);
      session.preview(result().commands);
    },
    finish: () => {
      if (!store.get().recording) return false;
      const now = performance.now();
      for (const t of takes) if (t.end === null) release(t, now);
      store.set(idle);
      const { commands, clipId } = result();
      if (!commands.length || !session.run('Record', commands)) {
        session.dropPreview();
        return false;
      }
      const clip = session.current().clips.find((c) => c.id === clipId);
      const ids = new Set(takes.map((t) => t.id));
      view.set({
        trackId: track,
        clipId,
        tab: 'notes',
        noteIds: clip?.notes.filter((n) => ids.has(n.id)).map((n) => n.id) ?? [],
      });
      return true;
    },
  };
}
