import { z } from 'zod';
import { MASTER_GAIN, TEMPO_BPM } from '../project/params.ts';
import { zName, zNumber, zSeed, zTick } from '../project/schema.ts';
import { assign, command } from './define.ts';

export const projectCommands = {
  'project.update': command({
    description: 'Rename the project or change its seed (every generator depends on the seed).',
    args: z.strictObject({ name: zName.optional(), seed: zSeed.optional() }),
    apply: (d, a) => assign(d, a),
  }),
  'tempo.set': command({
    description: 'Set the tempo. Clips in seconds keep their length.',
    args: z.strictObject({ bpm: zNumber(TEMPO_BPM) }),
    apply: (d, a) => {
      d.tempo.bpm = a.bpm;
    },
  }),
  'loop.set': command({
    description: 'Set the loop range (start included, end excluded) or switch it on and off.',
    args: z.strictObject({
      enabled: z.boolean().optional(),
      start: zTick.optional(),
      end: zTick.optional(),
    }),
    apply: (d, a) => assign(d.loop, a),
  }),
  'master.set': command({
    description: 'Set the master volume.',
    args: z.strictObject({ gain: zNumber(MASTER_GAIN) }),
    apply: (d, a) => {
      d.master.gain = a.gain;
    },
  }),
};
