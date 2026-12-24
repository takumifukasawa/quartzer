import type { ParamValue } from './param-def.ts';
import { deviceDef, type DeviceType, paramDef } from './params.ts';

/** note values in beats: D is dotted, T is a triplet */
const BEATS: Readonly<Record<string, number>> = {
  '4/1': 16,
  '2/1': 8,
  '1/1': 4,
  '1/2D': 3,
  '1/2': 2,
  '1/2T': 4 / 3,
  '1/4D': 1.5,
  '1/4': 1,
  '1/4T': 2 / 3,
  '1/8D': 0.75,
  '1/8': 0.5,
  '1/8T': 1 / 3,
  '1/16D': 0.375,
  '1/16': 0.25,
  '1/16T': 1 / 6,
  '1/32': 0.125,
};

/** The parameter that follows the tempo while `sync` of the device is on, or null. */
export function syncTarget(
  type: DeviceType,
  params: Readonly<Record<string, ParamValue>>,
): 'time' | 'rate' | null {
  if (!Object.hasOwn(BEATS, String(params.sync))) return null;
  return Object.hasOwn(deviceDef(type).params, 'time') ? 'time' : 'rate';
}

/**
 * The parameters as they sound: with `sync`, the time or rate is that of the note value. One that
 * the device cannot reach is halved or doubled until it fits, so it stays on the beat.
 */
export function syncedParams(
  type: DeviceType,
  params: Readonly<Record<string, ParamValue>>,
  bpm: number,
): Readonly<Record<string, ParamValue>> {
  const target = syncTarget(type, params);
  const def = target && paramDef(type, target);
  if (!target || def?.kind !== 'number') return params;
  const seconds = ((BEATS[String(params.sync)] as number) * 60) / bpm;
  let value = target === 'time' ? seconds : 1 / seconds;
  while (value > def.max) value /= 2;
  while (value < def.min) value *= 2;
  return { ...params, [target]: value };
}
