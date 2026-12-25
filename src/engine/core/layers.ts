import { slotName, upToOf } from '../../project/samples.ts';
import type { PlanSample, PlanSounds } from './plan.ts';

/** The recorded sound of a slot for a velocity: the layer with the lowest limit that reaches it. */
export function soundAt(
  sounds: PlanSounds | undefined,
  slot: string,
  velocity: number,
): PlanSample | undefined {
  let lowest = Infinity;
  let found = sounds?.[slot];
  for (const [key, sample] of Object.entries(sounds ?? {})) {
    const upTo = upToOf(key);
    if (upTo === null || upTo < velocity || upTo >= lowest || slotName(key) !== slot) continue;
    lowest = upTo;
    found = sample;
  }
  return found;
}
