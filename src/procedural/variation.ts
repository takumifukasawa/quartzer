import { paramDef } from '../project/params.ts';
import type { Project, VariationGenerator, VariationValue } from '../project/schema.ts';
import { createStream } from './random.ts';

export const CANDIDATE_COUNT = 4;

export type Candidate = { index: number; seed: number; values: VariationValue[] };

const round = (v: number, digits: number) => Number(v.toFixed(digits));

/** Candidate `index` of the rule: one value per item. A locked item keeps the device's value. */
export function variationCandidate(
  project: Project,
  g: VariationGenerator,
  index: number,
): Candidate {
  const values = g.items.flatMap((item): VariationValue[] => {
    const device = project.devices.find((d) => d.id === item.deviceId);
    const def = device && paramDef(device.type, item.param);
    const current = device?.params[item.param];
    if (!def || def.kind !== 'number' || typeof current !== 'number') return [];
    if (item.locked) return [{ deviceId: item.deviceId, param: item.param, value: current }];
    const u = createStream(project.seed, g.id, g.seed, index, item.deviceId, item.param)();
    const raw =
      def.scale === 'log'
        ? item.min * (item.max / item.min) ** u
        : item.min + u * (item.max - item.min);
    const value = def.integer ? Math.round(raw) : round(raw, 5);
    return [
      {
        deviceId: item.deviceId,
        param: item.param,
        value: Math.min(item.max, Math.max(item.min, value)),
      },
    ];
  });
  return { index, seed: g.seed, values };
}

export const variationCandidates = (project: Project, g: VariationGenerator): Candidate[] =>
  Array.from({ length: CANDIDATE_COUNT }, (_, i) => variationCandidate(project, g, i));

/** The project with the values on its devices; the input is untouched. */
export function withValues(project: Project, values: readonly VariationValue[]): Project {
  return {
    ...project,
    devices: project.devices.map((d) => {
      const own = values.filter((v) => v.deviceId === d.id);
      return own.length
        ? {
            ...d,
            params: { ...d.params, ...Object.fromEntries(own.map((v) => [v.param, v.value])) },
          }
        : d;
    }),
  };
}
