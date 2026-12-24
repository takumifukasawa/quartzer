import type { FilterType } from '../../engine/dsp/filter.ts';

/**
 * What a device does to sound, as points from the formulas of the engine. x and y are 0..1, y up.
 * They follow the parameters; they are not measured from the output.
 */
export type Point = readonly [x: number, y: number];

const STEPS = 120;
export const sampled = (f: (x: number) => number): Point[] =>
  Array.from({ length: STEPS + 1 }, (_, i) => [i / STEPS, f(i / STEPS)]);

export const FILTER_RANGE = { low: 20, high: 20000, floorDb: -36, topDb: 24 };
/** level in dB at `hz`: the two-pole response of the engine's filter */
export function filterDb(type: FilterType, cutoff: number, q: number, hz: number): number {
  const w = hz / cutoff;
  const k = 1 / Math.max(0.1, q);
  const size = Math.hypot(1 - w * w, k * w);
  const top = type === 'lowpass' ? 1 : type === 'highpass' ? w * w : k * w;
  return 20 * Math.log10(top / size);
}
