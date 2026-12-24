import { useEffect } from 'react';
import type { Command } from '../commands/batch.ts';
import {
  importWavCommands,
  layerFileCommands,
  loadCommands,
  padCommands,
  readWav,
  soundName,
  WavError,
  type WavFile,
} from '../commands/wav-file.ts';
import { pieceOfFile } from '../commands/pad-names.ts';
import { DRUM_PIECES, type DrumPiece } from '../project/devices/drums.ts';
import type { Problem } from '../project/problems.ts';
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

function hear(app: App, deviceId: string, piece: DrumPiece | undefined, velocity: number) {
  const device = app.session.current().devices.find((d) => d.id === deviceId);
  const pitch = piece
    ? DRUM_PIECES.find((p) => p.id === piece)?.pitches[0]
    : Number(device?.params.root);
  if (device && pitch !== undefined && !app.player.get().playing)
    void app.player.preview(device.trackId, pitch, velocity, 0.6);
}

/** Another sound for a sampler, or for a pad of drums; it is played once. */
function load(app: App, deviceId: string, file: Chosen, piece?: DrumPiece) {
  const id = `smp_${crypto.randomUUID()}`;
  const name = soundName(file.name);
  const ok = add(app, file, 'Load WAV file', (wav) =>
    piece ? padCommands(wav, name, deviceId, piece, id) : loadCommands(wav, name, deviceId, id),
  );
  if (ok) hear(app, deviceId, piece, 110);
}
export async function loadWav(app: App, deviceId: string, piece?: DrumPiece): Promise<void> {
  const file = await choose(app);
  if (file) load(app, deviceId, file, piece);
}

/** A sound for softer notes; it is played once. */
export async function loadLayer(
  app: App,
  deviceId: string,
  piece: DrumPiece | undefined,
  upTo: number,
): Promise<void> {
  const file = await choose(app);
  if (!file) return;
  const id = `smp_${crypto.randomUUID()}`;
  const ok = add(app, file, 'Add layer', (wav) =>
    layerFileCommands(wav, soundName(file.name), deviceId, piece, upTo, id),
  );
  if (ok) hear(app, deviceId, piece, upTo);
}

/** A track of its own for the file, with a clip as long as the sound. */
export function addWavTrack(app: App, file: Chosen, at: number) {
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
  if (file) addWavTrack(app, file, app.view.get().cursor);
}

/** One file goes on the pad it was dropped on; several find their pads by their names. */
function loadPads(app: App, deviceId: string, files: readonly Chosen[], under: string | undefined) {
  const [only] = files;
  const pad = DRUM_PIECES.find((p) => p.id === under)?.id;
  if (files.length === 1 && only && pad) return load(app, deviceId, only, pad);
  const commands: Command[] = [];
  const taken = new Set<DrumPiece>();
  const problems: Problem[] = [];
  for (const file of files) {
    const refuse = (message: string) =>
      problems.push({ code: 'invalid-shape', message: `${file.name}: ${message}` });
    const piece = pieceOfFile(file.name);
    if (!piece) refuse('its name does not say which drum it is. Drop it on a pad');
    else if (taken.has(piece)) refuse('another of these files is for the same pad');
    else
      try {
        const id = `smp_${crypto.randomUUID()}`;
        commands.push(
          ...padCommands(readWav(file.bytes), soundName(file.name), deviceId, piece, id),
        );
        taken.add(piece);
      } catch (e) {
        if (!(e instanceof WavError)) throw e;
        refuse(e.message);
      }
  }
  if ((!commands.length || app.session.run('Load WAV files', commands)) && problems.length)
    app.session.refuse(problems);
}

/** WAV files dropped on the window: on a sampler or drums they become its sounds, elsewhere a new track. */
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
      const kit = target?.closest<HTMLElement>('[data-kit]')?.dataset.kit;
      const pad = target?.closest<HTMLElement>('[data-piece]')?.dataset.piece;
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
      if (kit) loadPads(app, kit, read, pad);
      else if (device && first) load(app, device, first);
      else for (const file of read) addWavTrack(app, file, at);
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
