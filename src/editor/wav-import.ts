import { useEffect } from 'react';
import type { Command } from '../commands/batch.ts';
import {
  importWavCommands,
  loadCommands,
  readWav,
  soundName,
  WavError,
  type WavFile,
} from '../commands/wav-file.ts';
import { secondsToTicks } from '../project/time.ts';
import { type App, useApp } from './app.ts';
import { snapTicks } from './timeline.ts';

type Chosen = { name: string; bytes: Uint8Array };

/** Reads the file and applies what is made of it; the reason is shown when it does not work. */
function add({ session, view }: App, file: Chosen, label: string, to: (wav: WavFile) => Command[]) {
  let wav: WavFile;
  try {
    wav = readWav(file.bytes);
  } catch (e) {
    if (!(e instanceof WavError)) throw e;
    session.refuse([{ code: 'invalid-shape', message: `${file.name}: ${e.message}` }]);
    return false;
  }
  const done = session.run(label, to(wav));
  if (done && wav.warnings.length) view.set({ notice: `${file.name}: ${wav.warnings.join('. ')}` });
  return done;
}

const choose = (app: App) => app.platform.openBytes('.wav,.wave,audio/wav,audio/x-wav');

/** Another sound for a sampler; it is played once. */
function load(app: App, deviceId: string, file: Chosen) {
  const id = `smp_${crypto.randomUUID()}`;
  const ok = add(app, file, 'Load WAV file', (wav) =>
    loadCommands(wav, soundName(file.name), deviceId, id),
  );
  const device = app.session.current().devices.find((d) => d.id === deviceId);
  if (ok && device && !app.player.get().playing)
    void app.player.preview(device.trackId, Number(device.params.root), 110, 0.6);
}
export async function loadWav(app: App, deviceId: string): Promise<void> {
  const file = await choose(app);
  if (file) load(app, deviceId, file);
}

/** A track of its own for the file, with a clip as long as the sound. */
function addTrack(app: App, file: Chosen, at: number) {
  const { session, view } = app;
  const before = new Set(session.current().tracks.map((t) => t.id));
  const ok = add(app, file, 'Import WAV file', (wav) =>
    importWavCommands(wav, soundName(file.name), at, () => crypto.randomUUID()),
  );
  const p = session.current();
  const track = ok && p.tracks.find((t) => !before.has(t.id));
  if (!track) return;
  const clip = p.clips.find((c) => c.trackId === track.id);
  view.set({ trackId: track.id, clipId: clip?.id ?? null, noteIds: [], tab: 'devices' });
}
export async function importWav(app: App): Promise<void> {
  const file = await choose(app);
  if (file) addTrack(app, file, app.view.get().cursor);
}

/** WAV files dropped on the window: on a sampler they become its sound, elsewhere a new track. */
export function useWavDrop(): void {
  const app = useApp();
  useEffect(() => {
    const over = (e: DragEvent) => {
      // without this the page would be left for the file, wherever it is dropped
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    const drop = async (e: DragEvent) => {
      const files = [...(e.dataTransfer?.files ?? [])];
      if (!files.length) return;
      e.preventDefault();
      if (document.querySelector('dialog[open]')) return;
      const target = e.target instanceof Element ? e.target : null;
      const device = target?.closest<HTMLElement>('[data-sampler]')?.dataset.sampler;
      const lanes = document.querySelector('.lanes');
      const inArrange = lanes && target?.closest('.arrange-scroll');
      const v = app.view.get();
      const { bpm } = app.session.current().tempo;
      const x = inArrange ? e.clientX - lanes.getBoundingClientRect().left : 0;
      const at = inArrange
        ? snapTicks(Math.max(0, secondsToTicks(x / v.zoom, bpm)), v, bpm, false)
        : v.cursor;
      const read = await Promise.all(
        files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })),
      );
      const [first] = read;
      if (device && first) load(app, device, first);
      else for (const file of read) addTrack(app, file, at);
    };
    const onDrop = (e: DragEvent) => void drop(e);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', onDrop);
    };
  }, [app]);
}
