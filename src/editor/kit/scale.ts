import type { NumberParam } from '../../project/params.ts';

/** Where a value lies in its range, 0..1; Hz and times by ratio */
export const toPosition = (def: NumberParam, v: number): number =>
  def.scale === 'log'
    ? Math.log(v / def.min) / Math.log(def.max / def.min)
    : (v - def.min) / (def.max - def.min);

/** The value at a position, in steps a person can read */
export function fromPosition(def: NumberParam, position: number): number {
  const f = Math.min(1, Math.max(0, position));
  if (f === 0) return def.min;
  if (f === 1) return def.max;
  const v =
    def.scale === 'log' ? def.min * (def.max / def.min) ** f : def.min + f * (def.max - def.min);
  if (def.integer) return Math.round(v);
  const digits = def.scale === 'log' && v >= 100 ? 0 : def.precision;
  return Number(v.toFixed(digits));
}
