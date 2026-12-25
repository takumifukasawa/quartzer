import { z } from 'zod';
import { MAX_UP_TO, sameSlot } from '../project/samples.ts';
import { zDrumPiece, zId } from '../project/schema.ts';
import { command, CommandError, find } from './define.ts';
import { dropUnusedSamples } from './sample-commands.ts';

export const layerCommands = {
  'device.setLayer': command({
    description:
      'Play another recorded sound for softer notes, on a sampler or on a pad of drums (`piece`) that has a recorded sound. It plays up to the velocity `upTo`; louder notes play the next layer, and the loudest the sound of device.setSample. The same `sampleId` again moves its limit, and null takes the layer away.',
    args: z.strictObject({
      deviceId: zId,
      piece: zDrumPiece.optional(),
      sampleId: zId,
      upTo: z.number().int().min(1).max(MAX_UP_TO).nullable(),
    }),
    apply: (d, { deviceId, piece, sampleId, upTo }) => {
      const device = find(d, 'devices', deviceId);
      const conflict = (message: string) => new CommandError('conflict', message, deviceId);
      const base = piece ? device.pads?.[piece] : device.sampleId;
      if (base === undefined)
        throw conflict('layers need a recorded sound first: use device.setSample');
      const all = device.layers ?? [];
      const others = all.filter((l) => !sameSlot(l, piece) || l.sampleId !== sampleId);
      if (upTo === null && others.length === all.length)
        throw conflict(`sample "${sampleId}" is not a layer here`);
      if (upTo !== null) {
        find(d, 'samples', sampleId);
        if (others.some((l) => sameSlot(l, piece) && l.upTo === upTo))
          throw conflict(`another layer already ends at velocity ${upTo}`);
        others.push({ ...(piece ? { piece } : {}), upTo, sampleId });
      }
      if (others.length) device.layers = others;
      else delete device.layers;
      dropUnusedSamples(d);
    },
  }),
};
