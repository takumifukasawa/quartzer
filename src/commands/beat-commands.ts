import { z } from 'zod';
import { GROOVES } from '../procedural/beat-grooves.ts';
import { beatRules } from '../project/beat-rules.ts';
import { type BeatGenerator, zId, zSeed, zStream } from '../project/schema.ts';
import { assign, command, find } from './define.ts';

export const beatCommands = {
  'beat.add': command({
    description:
      'Add a rule that writes a drum rhythm into a clip in ticks, for a track with a `drums` device. Without a swing it gets the usual one of its style.',
    args: z.strictObject(beatRules).partial().extend({
      id: zId.optional(),
      clipId: zId,
      seed: zSeed.optional(),
      stream: zStream.optional(),
    }),
    apply: (d, { id, clipId, ...given }, ctx) => {
      const style = given.style ?? 'house';
      const g: BeatGenerator = {
        id: ctx.newId('gen', id),
        type: 'beat',
        algorithmVersion: 1,
        clipId: find(d, 'clips', clipId).id,
        enabled: true,
        seed: 1,
        style,
        density: 0.5,
        change: 0.2,
        fillEvery: 4,
        swing: GROOVES[style].swing,
        silenced: [],
      };
      assign(g, given);
      d.generators.push(g);
    },
  }),
};
