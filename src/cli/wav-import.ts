import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import type { Command } from '../commands/batch.ts';
import {
  drumsOf,
  importWavCommands,
  loadCommands,
  padCommands,
  readWav,
  samplerOf,
  soundName,
  type WavFile,
} from '../commands/wav-file.ts';
import { zDrumPiece } from '../project/schema.ts';
import type { Project } from '../project/schema.ts';
import { type Args, text, UsageError } from './args.ts';

/** The edits that put a WAV file into a project: a track of its own, the sound of a sampler or a pad of drums. */
export async function wavCommands(
  project: Project,
  path: string,
  a: Args,
): Promise<{ wav: WavFile; commands: Command[] }> {
  const at = Number(text(a, 'at') ?? 0);
  if (!Number.isInteger(at) || at < 0) throw new UsageError('--at is a position in whole ticks');
  const trackId = text(a, 'track');
  const pad = zDrumPiece.optional().safeParse(text(a, 'piece'));
  if (!pad.success) throw new UsageError(`--piece is ${zDrumPiece.options.join(', ')}`);
  const piece = pad.data;
  if (piece && !trackId) throw new UsageError('--piece needs --track <id> of a drum track');
  const drums = piece && trackId ? drumsOf(project, trackId) : null;
  if (drums === undefined) throw new UsageError(`track "${trackId}" has no drums`);
  const sampler = drums || trackId === undefined ? null : samplerOf(project, trackId);
  if (sampler === undefined)
    throw new UsageError(`track "${trackId}" has no sampler; for drums give --piece <sound>`);
  const wav = readWav(await readFile(path));
  const name = text(a, 'name') ?? soundName(basename(path));
  const newId = () => crypto.randomUUID();
  return {
    wav,
    commands:
      drums && piece
        ? padCommands(wav, name, drums.id, piece, `smp_${newId()}`)
        : sampler
          ? loadCommands(wav, name, sampler.id, `smp_${newId()}`)
          : importWavCommands(wav, name, at, newId),
  };
}
