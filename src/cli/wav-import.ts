import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import type { Command } from '../commands/batch.ts';
import {
  importWavCommands,
  loadCommands,
  readWav,
  samplerOf,
  soundName,
  type WavFile,
} from '../commands/wav-file.ts';
import type { Project } from '../project/schema.ts';
import { type Args, text, UsageError } from './args.ts';

/** The edits that put a WAV file into a project: a track of its own, or the sound of a sampler. */
export async function wavCommands(
  project: Project,
  path: string,
  a: Args,
): Promise<{ wav: WavFile; commands: Command[] }> {
  const at = Number(text(a, 'at') ?? 0);
  if (!Number.isInteger(at) || at < 0) throw new UsageError('--at is a position in whole ticks');
  const trackId = text(a, 'track');
  const sampler = trackId === undefined ? null : samplerOf(project, trackId);
  if (sampler === undefined) throw new UsageError(`track "${trackId}" has no sampler`);
  const wav = readWav(await readFile(path));
  const name = text(a, 'name') ?? soundName(basename(path));
  const newId = () => crypto.randomUUID();
  return {
    wav,
    commands: sampler
      ? loadCommands(wav, name, sampler.id, `smp_${newId()}`)
      : importWavCommands(wav, name, at, newId),
  };
}
