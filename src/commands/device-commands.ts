import { z } from 'zod';
import { defaultParams, deviceDef } from '../project/params.ts';
import { zDeviceType, zId, zParamValues } from '../project/schema.ts';
import { CHAIN_IDS, type ChainId, CHAINS } from './chains.ts';
import { presetParams, SYNTH_PRESET_IDS, type SynthPresetId } from './synth-presets.ts';
import { dropUnusedSamples } from './sample-commands.ts';
import { assign, command, CommandError, find, removeWhere } from './define.ts';

export const deviceCommands = {
  'device.add': command({
    description: 'Add a device at the end of a track chain. A track has at most one instrument.',
    args: z.strictObject({
      id: zId.optional(),
      trackId: zId,
      type: zDeviceType,
      params: zParamValues.optional(),
    }),
    apply: (d, a, ctx) => {
      find(d, 'tracks', a.trackId);
      d.devices.push({
        id: ctx.newId('dev', a.id),
        trackId: a.trackId,
        type: a.type,
        enabled: true,
        params: { ...defaultParams(a.type), ...a.params },
      });
    },
  }),
  'device.addChain': command({
    description:
      'Add several effects with settings for one purpose at the end of a track chain; see `chains` in the catalogue. They are ordinary devices afterwards.',
    args: z.strictObject({ trackId: zId, chain: z.enum(CHAIN_IDS as [ChainId, ...ChainId[]]) }),
    apply: (d, a, ctx) => {
      find(d, 'tracks', a.trackId);
      for (const { type, params } of CHAINS[a.chain].devices)
        d.devices.push({
          id: ctx.newId('dev'),
          trackId: a.trackId,
          type,
          enabled: true,
          params: { ...defaultParams(type), ...params },
        });
    },
  }),
  'device.update': command({
    description: 'Set parameters (only the ones given) or switch the device on and off.',
    args: z.strictObject({
      deviceId: zId,
      enabled: z.boolean().optional(),
      params: zParamValues.optional(),
    }),
    apply: (d, { deviceId, params, enabled }) => {
      const device = find(d, 'devices', deviceId);
      assign(device, { enabled });
      if (params) Object.assign(device.params, params);
    },
  }),
  'device.applyPreset': command({
    description:
      'Set every parameter of a synth to a preset; see `synthPresets` in the catalogue. What a preset leaves out gets its default. Automation and effects stay.',
    args: z.strictObject({
      deviceId: zId,
      preset: z.enum(SYNTH_PRESET_IDS as [SynthPresetId, ...SynthPresetId[]]),
    }),
    apply: (d, { deviceId, preset }) => {
      const device = find(d, 'devices', deviceId);
      if (device.type !== 'synth')
        throw new CommandError('conflict', 'only a synth has presets', deviceId);
      device.params = presetParams(preset);
    },
  }),
  'device.move': command({
    description: 'Move an effect to another place among the effects of its track (0 is first).',
    args: z.strictObject({ deviceId: zId, index: z.number().int().min(0) }),
    apply: (d, a) => {
      const device = find(d, 'devices', a.deviceId);
      if (deviceDef(device.type).role === 'instrument')
        throw new CommandError('conflict', 'the instrument is always first', a.deviceId);
      const rest = d.devices.filter((x) => x.id !== device.id);
      const effects = rest.filter(
        (x) => x.trackId === device.trackId && deviceDef(x.type).role === 'effect',
      );
      const before = effects[a.index];
      const at = before ? rest.indexOf(before) : rest.length;
      const next = [...rest.slice(0, at), device, ...rest.slice(at)];
      d.devices.splice(0, d.devices.length, ...next);
    },
  }),
  'device.remove': command({
    description: 'Remove a device with its automation and its items in the variation rule.',
    args: z.strictObject({ deviceId: zId }),
    apply: (d, { deviceId }) => {
      find(d, 'devices', deviceId);
      removeWhere(d.devices, (x) => x.id === deviceId);
      dropUnusedSamples(d);
      removeWhere(
        d.automation,
        (l) => l.target.kind === 'device' && l.target.deviceId === deviceId,
      );
      for (const g of d.generators) {
        if (g.type !== 'variation') continue;
        removeWhere(g.items, (i) => i.deviceId === deviceId);
        for (const s of g.saved) removeWhere(s.values, (v) => v.deviceId === deviceId);
      }
    },
  }),
};
