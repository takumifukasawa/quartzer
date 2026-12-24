import { createContext, useContext, useSyncExternalStore } from 'react';
import { createProject, type Template } from '../commands/templates.ts';
import type { PlayOptions } from '../engine/core/engine.ts';
import { compile } from '../engine/compile.ts';
import { createPlayer, type Player } from '../engine/live/player.ts';
import { createRenderer, type Renderer } from '../engine/live/renderer.ts';
import type { DiskFile, Platform } from '../platform/types.ts';
import { clipDurationSeconds, clipStartSeconds, projectEndSeconds } from '../procedural/resolve.ts';
import type { Project } from '../project/schema.ts';
import { BEATS_PER_BAR, secondsToTicks, ticksToSeconds } from '../project/time.ts';
import { serializeProject } from '../project/validate.ts';
import { type Clipboard, createClipboard } from './clipboard.ts';
import { createLiveInput, type LiveInput } from './record/live-input.ts';
import { createMidi, type Midi } from './record/midi.ts';
import { createRecorder, type Recorder } from './record/recorder.ts';
import { type Autosave, createAutosave } from './store/autosave.ts';
import { createFileLink, type FileLink } from './store/file-link.ts';
import { createSession, type Session } from './store/session.ts';
import { createStore, INITIAL_VIEW, type Store, useValue, type ViewState } from './store/view.ts';

/** what the transport plays: the project from the cursor, or one clip alone */
type Playing =
  { kind: 'project'; recording?: boolean } | { kind: 'clip'; clipId: string; repeat: boolean };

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
  /** records on the selected track from the start position, or ends that */
  toggleRecord: () => void;
  togglePlay: () => void;
  /** moves the start position; while playing, playback jumps there */
  seek: (ticks: number) => void;
  audition: (clipId: string, repeat: boolean) => void;
  /** song position in seconds: what is heard, or the start position */
  position: () => number;
  create: (template: Template) => Promise<void>;
  /** opens a project from the app's storage or from a file; `disk` is that file where it has a path */
  open: (project: Project, from: 'storage' | 'file', disk?: DiskFile) => Promise<void>;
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
    create: async (template) => {
      await autosave.flush();
      show(createProject(template, `prj_${crypto.randomUUID()}`, randomSeed()));
      autosave.opened({ stamp: null, stored: false, fileRevision: null });
      await file?.attach(null);
    },
    open: async (project, from, disk) => {
      await autosave.flush();
      const stored = await platform.load(project.id).catch(() => null);
      show(project);
      autosave.opened({
        stamp: stored?.stamp ?? null,
        stored: from === 'storage' && stored !== null,
        fileRevision: from === 'file' ? project.revision : null,
      });
      if (from === 'storage') await file?.restore();
      else await file?.attach(disk ?? null);
    },
    save: () => (file ? file.save(jsonName()) : download()),
    saveAs: () => (file ? file.saveAs(jsonName()) : download()),
  };
}

/** a removed track, clip or note cannot stay selected */
function dropLostSelection(view: Store<ViewState>, p: Project) {
  const v = view.get();
  const clip = p.clips.find((c) => c.id === v.clipId);
  const trackId = p.tracks.some((t) => t.id === v.trackId) ? v.trackId : (p.tracks[0]?.id ?? null);
  if (trackId !== v.trackId || (v.clipId && !clip))
    view.set({ trackId, clipId: clip ? v.clipId : null, noteIds: clip ? v.noteIds : [] });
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
