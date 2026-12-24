import { decodeSamples } from '../project/samples.ts';
import type { Sample } from '../project/schema.ts';

export const PEAKS = 600;
const known = new WeakMap<Sample, Float32Array>();

/** The highest level in each of `PEAKS` equal parts of the sound; the highest of all is 1. */
export function samplePeaks(sample: Sample): Float32Array {
  let peaks = known.get(sample);
  if (peaks) return peaks;
  peaks = new Float32Array(PEAKS);
  const pcm = decodeSamples(sample);
  let top = 1;
  for (let i = 0; i < PEAKS; i++) {
    const from = Math.floor((i * sample.frames) / PEAKS) * sample.channels;
    const to = Math.max(
      from + sample.channels,
      Math.floor(((i + 1) * sample.frames) / PEAKS) * sample.channels,
    );
    let high = 0;
    for (let j = from; j < to; j++) high = Math.max(high, Math.abs(pcm[j] ?? 0));
    peaks[i] = high;
    top = Math.max(top, high);
  }
  for (let i = 0; i < PEAKS; i++) peaks[i] = (peaks[i] as number) / top;
  known.set(sample, peaks);
  return peaks;
}

/**
 * The outline of a part of the sound, `from` to `to` in shares of the file (backwards when `to` is
 * the smaller one), in a box at `x` of the given size.
 */
export function wavePath(
  peaks: Float32Array,
  from: number,
  to: number,
  box: { x: number; width: number; height: number },
): string {
  const count = Math.max(2, Math.ceil(Math.abs(to - from) * PEAKS));
  const mid = box.height / 2;
  const at = (i: number) => {
    const share = from + ((to - from) * i) / (count - 1);
    const peak = peaks[Math.min(PEAKS - 1, Math.max(0, Math.floor(share * PEAKS)))] ?? 0;
    return [box.x + (box.width * i) / (count - 1), Math.max(0.01, peak) * mid * 0.95] as const;
  };
  let top = '';
  let bottom = '';
  for (let i = 0; i < count; i++) {
    const [x, h] = at(i);
    top += `${i ? 'L' : 'M'}${x.toFixed(4)} ${(mid - h).toFixed(3)}`;
    bottom = `L${x.toFixed(4)} ${(mid + h).toFixed(3)}${bottom}`;
  }
  return `${top}${bottom}Z`;
}
