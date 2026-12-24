import { zipSync } from 'fflate';
import type { RenderedFile } from '../engine/live/renderer.ts';
import { type BitDepth, encodeWav } from '../engine/wav.ts';
import type { Platform } from '../platform/types.ts';
import { projectToMidi } from '../commands/midi-file.ts';
import { type App, fileName } from './app.ts';

export type NamedFile = { name: string; file: RenderedFile };

/** One WAV, or a ZIP of several (a browser asks before it saves many files). */
export async function saveWavs(
  platform: Platform,
  files: readonly NamedFile[],
  title: string,
  bits: BitDepth,
): Promise<void> {
  const used = new Set<string>();
  const unique = (name: string) => {
    let out = fileName(name);
    for (let i = 2; used.has(out.toLowerCase()); i++) out = `${fileName(name)}-${i}`;
    used.add(out.toLowerCase());
    return `${out}.wav`;
  };
  const wavs = files.map(({ name, file }) => ({
    name: unique(name),
    data: encodeWav(file.left, file.right, file.sampleRate, bits),
  }));
  const [only] = wavs;
  if (!only) return;
  if (wavs.length === 1) return platform.saveFile(only.name, only.data, 'audio/wav');
  const zip = zipSync(Object.fromEntries(wavs.map((w) => [w.name, w.data])), { level: 0 });
  await platform.saveFile(
    `${fileName(title)}.zip`,
    zip as Uint8Array<ArrayBuffer>,
    'application/zip',
  );
}

/** The notes of all tracks; sounds, volumes and effects have no place in a MIDI file. */
export async function saveMidi({ session, platform }: App): Promise<void> {
  const { project } = session.get();
  await platform.saveFile(`${fileName(project.name)}.mid`, projectToMidi(project), 'audio/midi');
}
