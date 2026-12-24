import { MAX_SAMPLE_SECONDS } from '../../project/samples.ts';

export type Take = {
  left: Float32Array<ArrayBuffer>;
  right: Float32Array<ArrayBuffer>;
  rate: number;
};

/** -50 dB: above the noise of a quiet room, below speech */
const QUIET = 0.003;
const BEFORE = 0.01;
const AFTER = 0.1;

/** Without the silence at both ends; a recording that is silent all through stays as it is. */
export function trimTake(take: Take): Take {
  const { left, right, rate } = take;
  const loud = (i: number) =>
    Math.max(Math.abs(left[i] as number), Math.abs(right[i] as number)) > QUIET;
  let from = 0;
  while (from < left.length && !loud(from)) from++;
  if (from === left.length) return take;
  let to = left.length - 1;
  while (!loud(to)) to--;
  from = Math.max(0, from - Math.round(BEFORE * rate));
  to = Math.min(left.length, to + 1 + Math.round(AFTER * rate));
  return { left: left.slice(from, to), right: right.slice(from, to), rate };
}

/** Collects the pieces of a recording up to the longest sound a project can hold. */
export function createCollector(rate: number) {
  const limit = MAX_SAMPLE_SECONDS * rate;
  const pieces: [Float32Array, Float32Array][] = [];
  let frames = 0;
  return {
    /** false when there is no more room */
    add: (channels: readonly Float32Array[]): boolean => {
      const [left, right = left] = channels;
      if (!left || !right) return true;
      const room = limit - frames;
      pieces.push([left.subarray(0, room), right.subarray(0, room)]);
      frames += Math.min(room, left.length);
      return frames < limit;
    },
    seconds: () => frames / rate,
    take: (): Take => {
      const [left, right] = [new Float32Array(frames), new Float32Array(frames)];
      let at = 0;
      for (const [l, r] of pieces) {
        left.set(l, at);
        right.set(r, at);
        at += l.length;
      }
      return { left, right, rate };
    },
  };
}
