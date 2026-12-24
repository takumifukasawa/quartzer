/** at or below this many dB a gain is silence */
const FLOOR_DB = -60;
export const dbToGain = (db: number): number => (db <= FLOOR_DB ? 0 : 10 ** (db / 20));
export const gainToDb = (gain: number): number => (gain > 0 ? 20 * Math.log10(gain) : -Infinity);
export const midiToHz = (pitch: number): number => 440 * 2 ** ((pitch - 69) / 12);
/** per-step factor of an exponential that covers all but `rest` of the way in `seconds` */
export const decayFactor = (seconds: number, stepsPerSecond: number, rest = 0.001): number =>
  rest ** (1 / Math.max(1, seconds * stepsPerSecond));
