import { z } from 'zod';
import { defaultParams } from '../project/params.ts';
import { TRACK_COLORS, zId, zName, zTrack } from '../project/schema.ts';
import { dropUnusedSamples } from './sample-commands.ts';
import { assign, command, find, removeWhere } from './define.ts';

const fields = zTrack.omit({ id: true }).partial();

export const trackCommands = {
  'track.add': command({
    description: 'Add a track at the end, with an instrument on it.',
    args: fields.extend({
      id: zId.optional(),
      name: zName,
      instrument: z.enum(['synth', 'drums', 'sampler']).optional().describe('Default: synth'),
      instrumentId: zId.optional().describe('Id for the instrument'),
    }),
    apply: (d, { id, instrument = 'synth', instrumentId, ...given }, ctx) => {
      const trackId = ctx.newId('trk', id);
      const track = {
        id: trackId,
        name: given.name,
        color: d.tracks.length % TRACK_COLORS,
        mute: false,
        solo: false,
        gain: 0,
        pan: 0,
      };
      assign(track, given);
      d.tracks.push(track);
      d.devices.push({
        id: ctx.newId('dev', instrumentId),
        trackId,
        type: instrument,
        enabled: true,
        params: defaultParams(instrument),
      });
    },
  }),
  'track.update': command({
    description: 'Change the name, colour, volume, pan, mute or solo of a track.',
    args: fields.extend({ trackId: zId }),
    apply: (d, { trackId, ...given }) => assign(find(d, 'tracks', trackId), given),
  }),
  'track.move': command({
    description: 'Move a track to another place in the list (0 is the top).',
    args: z.strictObject({ trackId: zId, index: z.number().int().min(0) }),
    apply: (d, a) => {
      const track = find(d, 'tracks', a.trackId);
      const from = d.tracks.indexOf(track);
      const [moved] = d.tracks.splice(from, 1);
      if (moved) d.tracks.splice(a.index, 0, moved);
    },
  }),
  'track.remove': command({
    description: 'Remove a track with its clips, devices, automation and generators.',
    args: z.strictObject({ trackId: zId }),
    apply: (d, { trackId }) => {
      find(d, 'tracks', trackId);
      const clips = new Set(d.clips.filter((c) => c.trackId === trackId).map((c) => c.id));
      removeWhere(d.tracks, (t) => t.id === trackId);
      removeWhere(d.clips, (c) => c.trackId === trackId);
      removeWhere(d.devices, (x) => x.trackId === trackId);
      dropUnusedSamples(d);
      removeWhere(d.automation, (l) => l.trackId === trackId);
      removeWhere(d.generators, (g) =>
        g.type === 'variation' ? g.trackId === trackId : clips.has(g.clipId),
      );
    },
  }),
};
