import { z } from 'zod';
import { resolveClipNotes } from '../procedural/resolve.ts';
import { variationCandidate } from '../procedural/variation.ts';
import { beatRules } from '../project/beat-rules.ts';
import {
  type HumanizeGenerator,
  humanizeRules,
  type PatternGenerator,
  patternRules,
  type VariationValue,
  zId,
  zName,
  zSeed,
  zStream,
  zVariationItem,
} from '../project/schema.ts';
import { assign, command, CommandError, find, type ProjectDraft, removeWhere } from './define.ts';

function variation(d: ProjectDraft, id: string) {
  const g = find(d, 'generators', id);
  if (g.type !== 'variation')
    throw new CommandError('conflict', `generator "${id}" is a ${g.type}, not a variation`, id);
  return g;
}

function setValues(d: ProjectDraft, values: readonly VariationValue[]) {
  for (const v of values) find(d, 'devices', v.deviceId).params[v.param] = v.value;
}

const zCandidate = z.number().int().min(0).max(63).describe('Candidate number, from 0');

export const generatorCommands = {
  'variation.add': command({
    description:
      'Add the variation rule of a track: parameters, ranges and locks from which candidates are drawn.',
    args: z.strictObject({
      id: zId.optional(),
      trackId: zId,
      seed: zSeed.optional(),
      items: z.array(zVariationItem.partial({ locked: true })).optional(),
    }),
    apply: (d, a, ctx) => {
      find(d, 'tracks', a.trackId);
      d.generators.push({
        id: ctx.newId('gen', a.id),
        type: 'variation',
        algorithmVersion: 1,
        trackId: a.trackId,
        seed: a.seed ?? 1,
        items: (a.items ?? []).map((i) => ({ ...i, locked: !!i.locked })),
        saved: [],
      });
    },
  }),
  'variation.setItem': command({
    description: 'Add a parameter to the variation rule, or change its range or lock.',
    args: zVariationItem
      .partial({ min: true, max: true, locked: true })
      .extend({ generatorId: zId }),
    apply: (d, { generatorId, deviceId, param, ...given }) => {
      const g = variation(d, generatorId);
      const item = g.items.find((i) => i.deviceId === deviceId && i.param === param);
      if (item) {
        assign(item, given);
        return;
      }
      if (given.min === undefined || given.max === undefined)
        throw new CommandError(
          'invalid-argument',
          `a new item (${param}) needs min and max`,
          generatorId,
        );
      g.items.push({ deviceId, param, min: given.min, max: given.max, locked: !!given.locked });
    },
  }),
  'variation.removeItem': command({
    description: 'Take a parameter out of the variation rule.',
    args: z.strictObject({ generatorId: zId, deviceId: zId, param: z.string() }),
    apply: (d, a) => {
      const g = variation(d, a.generatorId);
      const match = (i: { deviceId: string; param: string }) =>
        i.deviceId === a.deviceId && i.param === a.param;
      if (!g.items.some(match))
        throw new CommandError('unknown-id', `"${a.param}" is not in the rule`, a.generatorId);
      removeWhere(g.items, match);
    },
  }),
  'variation.adopt': command({
    description: 'Write the values of a candidate of the current seed to the devices.',
    args: z.strictObject({ generatorId: zId, candidate: zCandidate }),
    apply: (d, a) =>
      setValues(d, variationCandidate(d, variation(d, a.generatorId), a.candidate).values),
  }),
  'variation.save': command({
    description: 'Keep a candidate with its seed and values under a name.',
    args: z.strictObject({
      generatorId: zId,
      candidate: zCandidate,
      name: zName,
      id: zId.optional(),
    }),
    apply: (d, a, ctx) => {
      const g = variation(d, a.generatorId);
      g.saved.push({
        id: ctx.newId('sav', a.id),
        name: a.name,
        seed: g.seed,
        candidate: a.candidate,
        values: variationCandidate(d, g, a.candidate).values,
      });
    },
  }),
  'variation.recall': command({
    description: 'Write the values of a kept candidate to the devices.',
    args: z.strictObject({ generatorId: zId, savedId: zId }),
    apply: (d, a) => {
      const saved = variation(d, a.generatorId).saved.find((s) => s.id === a.savedId);
      if (!saved) throw new CommandError('unknown-id', `"${a.savedId}" does not exist`, a.savedId);
      setValues(d, saved.values);
    },
  }),
  'variation.removeSaved': command({
    description: 'Delete a kept candidate.',
    args: z.strictObject({ generatorId: zId, savedId: zId }),
    apply: (d, a) => {
      const g = variation(d, a.generatorId);
      if (!g.saved.some((s) => s.id === a.savedId))
        throw new CommandError('unknown-id', `"${a.savedId}" does not exist`, a.savedId);
      removeWhere(g.saved, (s) => s.id === a.savedId);
    },
  }),
  'pattern.add': command({
    description: 'Add a rule that writes notes from a scale into a clip in ticks.',
    args: z.strictObject(patternRules).partial().extend({
      id: zId.optional(),
      clipId: zId,
      seed: zSeed.optional(),
      stream: zStream.optional(),
    }),
    apply: (d, { id, clipId, ...given }, ctx) => {
      const g: PatternGenerator = {
        id: ctx.newId('gen', id),
        type: 'pattern',
        algorithmVersion: 1,
        clipId: find(d, 'clips', clipId).id,
        enabled: true,
        seed: 1,
        scale: 'minor pentatonic',
        root: 57,
        range: 8,
        step: 240,
        density: 0.6,
        gate: 0.8,
        velocityMin: 70,
        velocityMax: 110,
        excluded: [],
      };
      assign(g, given);
      d.generators.push(g);
    },
  }),
  'humanize.add': command({
    description: 'Add a rule that shapes velocity and timing of the notes of a clip in ticks.',
    args: z.strictObject(humanizeRules).partial().extend({
      id: zId.optional(),
      clipId: zId,
      seed: zSeed.optional(),
      stream: zStream.optional(),
    }),
    apply: (d, { id, clipId, ...given }, ctx) => {
      const g: HumanizeGenerator = {
        id: ctx.newId('gen', id),
        type: 'humanize',
        algorithmVersion: 1,
        clipId: find(d, 'clips', clipId).id,
        enabled: true,
        seed: 1,
        velocity: 12,
        timing: 10,
        accentEvery: 4,
        accentAmount: 12,
        swing: 0,
      };
      assign(g, given);
      d.generators.push(g);
    },
  }),
  'generator.update': command({
    description: 'Change the seed or the rules of a generator. Rules of another type are refused.',
    args: z
      .strictObject({ ...patternRules, ...humanizeRules, ...beatRules })
      .partial()
      .extend({ generatorId: zId, seed: zSeed.optional(), enabled: z.boolean().optional() }),
    apply: (d, { generatorId, ...given }) => {
      const g = find(d, 'generators', generatorId);
      for (const key of Object.keys(given))
        if (!Object.hasOwn(g, key))
          throw new CommandError('invalid-argument', `a ${g.type} has no "${key}"`, generatorId);
      assign(g as Record<string, unknown>, given);
    },
  }),
  'generator.remove': command({
    description: 'Remove a generator. Its notes or changes disappear; bake first to keep them.',
    args: z.strictObject({ generatorId: zId }),
    apply: (d, { generatorId }) => {
      find(d, 'generators', generatorId);
      removeWhere(d.generators, (g) => g.id === generatorId);
    },
  }),
  'clip.bake': command({
    description:
      'Turn the result of the pattern, beat and humanize rules of a clip into plain notes.',
    args: z.strictObject({ clipId: zId }),
    apply: (d, { clipId }) => {
      const clip = find(d, 'clips', clipId);
      const own = (g: ProjectDraft['generators'][number]) =>
        g.type !== 'variation' && g.clipId === clipId;
      if (!d.generators.some(own))
        throw new CommandError('conflict', `clip "${clipId}" has no rules to bake`, clipId);
      clip.notes = resolveClipNotes(d, clip).map((n) => ({ ...n }));
      removeWhere(d.generators, own);
    },
  }),
};
