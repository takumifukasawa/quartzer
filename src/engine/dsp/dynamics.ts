/** width in dB of the bend at the threshold */
const KNEE = 6;
/** dB to turn down for a level, both in dB */
export function reduction(level: number, threshold: number, ratio: number): number {
  const over = level - threshold;
  const slope = 1 - 1 / ratio;
  if (over <= -KNEE / 2) return 0;
  if (over >= KNEE / 2) return over * slope;
  return (slope * (over + KNEE / 2) ** 2) / (2 * KNEE);
}

/** share of the way to a target that is left after one sample; `seconds` covers all but 1/e */
export const lag = (seconds: number, sampleRate: number): number =>
  Math.exp(-1 / Math.max(1, seconds * sampleRate));
