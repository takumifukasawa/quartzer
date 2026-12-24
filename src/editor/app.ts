import { createContext, useContext, useSyncExternalStore } from 'react';
import { createProject, type Template } from '../commands/templates.ts';
import type { PlayOptions } from '../engine/core/engine.ts';
import { compile } from '../engine/compile.ts';
import { createPlayer, type Player } from '../engine/live/player.ts';
import { createRenderer, type Renderer } from '../engine/live/renderer.ts';
import type { DiskFile, Platform } from '../platform/types.ts';
import {
  clipDurationSeconds,
  clipStartSeconds,
  projectEndSeconds,
  resolveClipNotes,
} from '../procedural/resolve.ts';
import type { Problem } from '../project/problems.ts';
import type { Project } from '../project/schema.ts';
import { BEATS_PER_BAR, secondsToTicks, ticksToSeconds } from '../project/time.ts';
import { parseProject, serializeProject } from '../project/validate.ts';
import { type Clipboard, createClipboard } from './clipboard.ts';
import { createLiveInput, type LiveInput } from './record/live-input.ts';
import { createMidi, type Midi } from './record/midi.ts';
import { createRecorder, type Recorder } from './record/recorder.ts';
import { type Autosave, createAutosave } from './store/autosave.ts';
import { createFileLink, type FileLink } from './store/file-link.ts';
import { createSession, type Session } from './store/session.ts';
import { createSounds, type Sounds } from './store/sounds.ts';
import { createStore, INITIAL_VIEW, type Store, useValue, type ViewState } from './store/view.ts';

/** what the transport plays: the project from the cursor, or one clip alone */
type Playing =
  { kind: 'project'; recording?: boolean } | { kind: 'clip'; clipId: string; repeat: boolean };

/** `answer` says whether to go on without what could not be saved */
export type Leaving = { answer: ((leave: boolean) => void) | null };

export type App = {
  platform: Platform;
  session: Session;
  autosave: Autosave;
  /** the project's file on disk, where the platform has such files */
  file: FileLink | null;
  view: Store<ViewState>;
  clipboard: Clipboard;
  player: Player;
  render: Renderer;
  recorder: Recorder;
  live: LiveInput;
  midi: Midi;
  sounds: Sounds;
  /** records on the selected track from the start position, or ends that */
  toggleRecord: () => void;
  togglePlay: () => void;
  /** moves the start position; while playing, playback jumps there */
  seek: (ticks: number) => void;
  audition: (clipId: string, repeat: boolean) => void;
  /** song position in seconds: what is heard, or the start position */
  position: () => number;
  /** ends a recording and takes its notes back, or undoes the last edit */
  undo: () => void;
  redo: () => void;
  /** ends a recording and saves; false when the project is not safely stored */
  keep: () => Promise<boolean>;
  /** a project that could not be saved is about to be left: the question to the person */
  leaving: Pick<Store<Leaving>, 'get' | 'subscribe'>;
  create: (template: Template) => Promise<void>;
  /** opens a project read from a file; `disk` is that file where it has a path */
  open: (project: Project, disk?: DiskFile) => Promise<void>;
  /**
   * Opens a project as the app's storage holds it now. `instead`: it takes the place of the open
   * one, whose changes are given up.
   */
  openStored: (id: string, instead?: boolean) => Promise<Problem[]>;
  /** to the project's file; in a browser, as a download */
  save: () => Promise<void>;
  saveAs: () => Promise<void>;
};

export const fileName = (name: string): string =>
  name.replace(/[^\p{L}\p{N} ._-]+/gu, '-').trim() || 'quartzer';

const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
export { randomSeed };

export function createApp(platform: Platform, initial: Project): App {
  const session = createSession(initial);
  const autosave = createAutosave(session, platform);
  const file = platform.files ? createFileLink(session, platform.files) : null;
  const view = createStore<ViewState>(INITIAL_VIEW);
  const clipboard = createClipboard(session, view);
  const player = createPlayer();
  const render = createRenderer();
  const recorder = createRecorder(session, view, player);
  const live = createLiveInput(view, player, recorder);
  const midi = createMidi(live);
  let playing: Playing = { kind: 'project' };

  const range = (p: Project): Pick<PlayOptions, 'loop' | 'end'> => {
    if (playing.kind === 'clip') {
      const { clipId, repeat } = playing;
      const clip = p.clips.find((c) => c.id === clipId);
      if (!clip) return { end: 0 };
      const start = clipStartSeconds(p, clip);
      const end = start + clipDurationSeconds(p, clip);
      return repeat ? { loop: { start, end } } : { end };
    }
    const { bpm } = p.tempo;
    // a recording goes on past the last clip
    if (playing.recording && !p.loop.enabled) return {};
    return p.loop.enabled
      ? { loop: { start: ticksToSeconds(p.loop.start, bpm), end: ticksToSeconds(p.loop.end, bpm) } }
      : { end: projectEndSeconds(p) };
  };

  let compiled: Project | null = null;
  const sync = () => {
    const p = session.current();
    if (p === compiled) return;
    compiled = p;
    player.setPlan(compile(p));
    if (player.get().playing) player.setRange(range(p));
    dropLostSelection(view, p);
  };
  session.subscribe(sync);
  sync();
  view.subscribe(() => player.setClick(view.get().click));
  // whatever ended the sound ended the recording
  player.subscribe(() => {
    if (!player.get().playing) recorder.finish();
  });

  const playProject = (recording = false) => {
    playing = { kind: 'project', recording };
    const p = session.current();
    const cursor = ticksToSeconds(view.get().cursor, p.tempo.bpm);
    const r = range(p);
    // from past the end there is nothing to hear: start over
    const past = cursor >= (r.loop?.end ?? r.end ?? Infinity);
    const from = past ? (r.loop?.start ?? 0) : cursor;
    const countIn = recording && view.get().countIn ? BEATS_PER_BAR : 0;
    void player.play({ from, ...r, end: r.loop ? undefined : r.end, countIn });
    return from;
  };

  const stop = () => {
    // first, while the position is still known
    recorder.finish();
    player.stop();
  };

  // the notes of a recording go into its track before that is removed
  session.beforeCommit((next) => {
    const track = recorder.track();
    if (track !== null && !next.tracks.some((t) => t.id === track)) stop();
  });
  const travel = (go: () => void, takesBack: boolean) => {
    const recording = recorder.track() !== null;
    const kept = recording && recorder.finish();
    if (recording) player.stop();
    if (!recording || (kept && takesBack)) go();
  };

  const keep = async () => {
    stop();
    await autosave.flush();
    return autosave.get().status === 'saved';
  };
  const leaving = createStore<Leaving>({ answer: null });
  /** whether another project may take the place of the open one */
  const leave = async (): Promise<boolean> => {
    if (await keep()) return true;
    view.set({ dialog: null });
    // the dialog about the other tab asks already
    if (autosave.get().status === 'conflict') return false;
    leaving.get().answer?.(false);
    return new Promise((resolve) => {
      const answer = (yes: boolean) => {
        leaving.set({ answer: null });
        resolve(yes);
      };
      leaving.set({ answer });
    });
  };

  const show = (project: Project) => {
    stop();
    const { click, countIn, keys, quantize } = view.get();
    session.replace(project);
    const clip = project.clips[0];
    const trackId = clip?.trackId ?? project.tracks[0]?.id ?? null;
    const seconds = clip?.timeBase === 'seconds';
    view.set({
      ...INITIAL_VIEW,
      click,
      countIn,
      keys,
      quantize,
      trackId,
      clipId: clip?.id ?? null,
      tab: clip ? 'notes' : 'devices',
      time: seconds ? 'seconds' : 'bars',
      zoom: seconds ? 400 : 60,
    });
  };

  const jsonName = () => `${fileName(session.get().project.name)}.quartzer.json`;
  const download = async () => {
    const { project } = session.get();
    await platform.saveFile(jsonName(), serializeProject(project), 'application/json');
    autosave.wroteFile(project.revision);
  };

  return {
    platform,
    session,
    autosave,
    file,
    view,
    clipboard,
    player,
    render,
    recorder,
    live,
    midi,
    sounds: createSounds(platform),
    toggleRecord: () => {
      if (recorder.store.get().recording) return stop();
      const { trackId } = view.get();
      if (!trackId) return;
      const { bpm } = session.current().tempo;
      const from = playProject(true);
      recorder.start(trackId, Math.round(secondsToTicks(from, bpm)));
    },
    togglePlay: () => {
      if (player.get().playing) stop();
      else playProject();
    },
    seek: (ticks) => {
      recorder.finish();
      view.set({ cursor: Math.max(0, Math.round(ticks)) });
      if (player.get().playing) playProject();
    },
    audition: (clipId, repeat) => {
      const p = session.current();
      const clip = p.clips.find((c) => c.id === clipId);
      if (!clip) return;
      recorder.finish();
      playing = { kind: 'clip', clipId, repeat };
      const from = clipStartSeconds(p, clip);
      void player.play({ from, ...range(p), trackIds: [clip.trackId], clipId });
    },
    position: () =>
      player.position() ?? ticksToSeconds(view.get().cursor, session.current().tempo.bpm),
    undo: () => travel(session.undo, true),
    redo: () => travel(session.redo, false),
    keep,
    leaving,
    create: async (template) => {
      if (!(await leave())) return;
      show(createProject(template, `prj_${crypto.randomUUID()}`, randomSeed()));
      autosave.opened({ stamp: null, stored: false, fileRevision: null });
      await file?.attach(null);
    },
    open: async (project, disk) => {
      // the same project from its file: the person has already chosen the file
      if (project.id === session.get().project.id) await keep();
      else if (!(await leave())) return;
      const stored = await platform.load(project.id).catch(() => null);
      show(project);
      autosave.opened({
        stamp: stored?.stamp ?? null,
        stored: false,
        fileRevision: project.revision,
      });
      await file?.attach(disk ?? null);
    },
    openStored: async (id, instead = false) => {
      if (instead) stop();
      else if (!(await leave())) return [];
      // read last, so that the content and its stamp belong together
      const stored = await platform.load(id);
      if (!stored) return [];
      const result = parseProject(JSON.stringify(stored.project));
      if (!result.ok) return result.problems;
      show(result.value);
      autosave.opened({ stamp: stored.stamp, stored: true, fileRevision: null });
      await file?.restore();
      return [];
    },
    save: () => (file ? file.save(jsonName()) : download()),
    saveAs: () => (file ? file.saveAs(jsonName()) : download()),
  };
}

/** What is gone cannot stay selected, and the track is always that of the clip. */
function dropLostSelection(view: Store<ViewState>, p: Project) {
  const v = view.get();
  const clip = p.clips.find((c) => c.id === v.clipId);
  const known = p.tracks.some((t) => t.id === v.trackId) ? v.trackId : (p.tracks[0]?.id ?? null);
  const trackId = clip?.trackId ?? known;
  let { noteIds } = v;
  if (noteIds.length) {
    const there = new Set(clip ? resolveClipNotes(p, clip).map((n) => n.id) : []);
    if (noteIds.some((id) => !there.has(id))) noteIds = noteIds.filter((id) => there.has(id));
  }
  if (trackId !== v.trackId || (v.clipId && !clip) || noteIds !== v.noteIds)
    view.set({ trackId, clipId: clip ? v.clipId : null, noteIds });
}

export const AppContext = createContext<App | null>(null);
export function useApp(): App {
  const app = useContext(AppContext);
  if (!app) throw new Error('AppContext is missing');
  return app;
}
export function useProject(): Project {
  const { session } = useApp();
  return useSyncExternalStore(session.subscribe, session.current);
}
export const useView = <V>(pick: (v: ViewState) => V): V => useValue(useApp().view, pick);
export const secondsToWholeTicks = (seconds: number, bpm: number): number =>
  Math.max(0, Math.round(secondsToTicks(seconds, bpm)));
