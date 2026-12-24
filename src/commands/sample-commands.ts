import { z } from 'zod';
import { sameSlot, sampleDataProblem, sampleProblem, samplesOf } from '../project/samples.ts';
import { zDrumPiece, zId, zSample } from '../project/schema.ts';
import { command, CommandError, find, type ProjectDraft, removeWhere } from './define.ts';

/** A sound stays as long as an instrument uses it; Undo brings both back. */
export function dropUnusedSamples(d: ProjectDraft) {
  const used = new Set(d.devices.flatMap(samplesOf));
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
      'Choose the sound of a sampler, or none (null). For drums, `piece` says which sound of the kit it replaces, and null brings the one of the kit back. Null also takes away the layers of device.setLayer there. The settings stay. A sound that no instrument uses any more is removed from the project.',
    args: z.strictObject({ deviceId: zId, sampleId: zId.nullable(), piece: zDrumPiece.optional() }),
    apply: (d, { deviceId, sampleId, piece }) => {
      const device = find(d, 'devices', deviceId);
      const id = sampleId === null ? null : find(d, 'samples', sampleId).id;
      if (device.type === 'drums') {
        if (!piece) throw new CommandError('invalid-argument', 'drums need a `piece`', deviceId);
        const { [piece]: _, ...rest } = device.pads ?? {};
        const pads = id === null ? rest : { ...rest, [piece]: id };
        if (Object.keys(pads).length) device.pads = pads;
        else delete device.pads;
      } else if (device.type !== 'sampler' || piece)
        throw new CommandError(
          'conflict',
          'only samplers and pads of drums have samples',
          deviceId,
        );
      else if (id === null) delete device.sampleId;
      else device.sampleId = id;
      if (id === null && device.layers) {
        // a layer cannot be there alone
        const rest = device.layers.filter((l) => !sameSlot(l, piece));
        if (rest.length) device.layers = rest;
        else delete device.layers;
      }
      dropUnusedSamples(d);
    },
  }),
};
