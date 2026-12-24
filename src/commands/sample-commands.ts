import { z } from 'zod';
import { sampleDataProblem, sampleProblem } from '../project/samples.ts';
import { zId, zSample } from '../project/schema.ts';
import { command, CommandError, find, type ProjectDraft, removeWhere } from './define.ts';

/** A sound stays as long as a sampler uses it; Undo brings both back. */
export function dropUnusedSamples(d: ProjectDraft) {
  const used = new Set(d.devices.map((x) => x.sampleId));
  if (d.samples.some((s) => !used.has(s.id))) removeWhere(d.samples, (s) => !used.has(s.id));
}

export const sampleCommands = {
  'sample.add': command({
    description:
      'Put a recorded sound into the project: 16-bit little-endian PCM, channels interleaved, as base64. Give it to a sampler with device.setSample in the same batch. From a WAV file, the CLI command wav-import does both.',
    args: zSample.extend({ id: zId.optional() }),
    apply: (d, a, ctx) => {
      const sample = { ...a, id: ctx.newId('smp', a.id) };
      const problem = sampleProblem(sample) ?? sampleDataProblem(sample);
      if (problem) throw new CommandError('invalid-argument', `the sound ${problem}`, sample.id);
      d.samples.push(sample);
    },
  }),
  'device.setSample': command({
    description:
      'Choose the sound of a sampler, or none (null). Its settings stay. A sound that no sampler uses any more is removed from the project.',
    args: z.strictObject({ deviceId: zId, sampleId: zId.nullable() }),
    apply: (d, { deviceId, sampleId }) => {
      const device = find(d, 'devices', deviceId);
      if (device.type !== 'sampler')
        throw new CommandError('conflict', 'only a sampler has a sample', deviceId);
      if (sampleId === null) delete device.sampleId;
      else device.sampleId = find(d, 'samples', sampleId).id;
      dropUnusedSamples(d);
    },
  }),
};
