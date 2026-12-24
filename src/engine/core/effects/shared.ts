import type { PlanParams } from '../plan.ts';

/** The value of a parameter now: automation where there is some, else the device value. */
export type Read = (param: string) => number;

/**
 * The nearest rate (Hz) that has whole cycles in the loop that plays, or the rate itself without a
 * loop. A movement that repeats has to use it, or the end of an exported loop does not meet its
 * beginning.
 */
export type Fit = {
  (hz: number): number;
  /** where a cycle of this (fitted) rate that began with the song or loop is now, or null while stopped */
  phase?: (hz: number) => number | null;
  /** the round of the loop that plays, and whether it plays from its start; null without a loop */
  lap?: () => { index: number; frames: number; whole: boolean } | null;
};

/** A stereo effect. `process` works in place on `n` samples from `at`. */
export type Effect = {
  process: (l: Float32Array, r: Float32Array, at: number, n: number, read: Read, fit: Fit) => void;
};
export type EffectDef = {
  create: (sampleRate: number, params: () => PlanParams) => Effect;
  /** seconds until its output is below -60 dB after the input stops */
  tail: (params: PlanParams) => number;
};

export const valueOf = (p: PlanParams, id: string) => p[id] as number;
/** per block of 32 samples: about 5 ms */
const SMOOTH = 0.13;

/** A parameter that glides to its value, starting on it. */
export function glide() {
  let v = NaN;
  return (target: number) => {
    v = Number.isNaN(v) ? target : v + (target - v) * SMOOTH;
    return v;
  };
}

/** `glide` for every parameter of an effect, by name. */
export function glides() {
  const all = new Map<string, ReturnType<typeof glide>>();
  return (id: string, target: number) => {
    let g = all.get(id);
    if (!g) all.set(id, (g = glide()));
    return g(target);
  };
}

/**
 * A rate that changes on its way through the loop does not add up to whole cycles, even when each
 * of its values would. This measures one round and spreads what is missing over the next ones, so
 * that the end meets the beginning: less than half a cycle per round.
 */
export function wholeLaps() {
  let index = -1;
  let whole = false;
  let total = 0;
  let correction = 0;
  /** `cycles` that pass in `count` samples, corrected */
  return (cycles: number, count: number, fit: Fit): number => {
    const lap = fit.lap?.();
    if (!lap) {
      index = -1;
      whole = false;
      correction = 0;
      return cycles;
    }
    if (lap.index !== index) {
      if (whole && lap.index === index + 1) correction = (Math.round(total) - total) / lap.frames;
      ({ index, whole } = lap);
      total = 0;
    }
    total += cycles;
    return cycles + correction * count;
  };
}

/** A position in a cycle, 0..1, that moves by whole blocks. */
export function cycle(sampleRate: number) {
  let phase = 0;
  const close = wholeLaps();
  return {
    /** where this block starts and ends; the end may lie beyond 1 */
    advance: (
      rate: number,
      count: number,
      fit: Fit,
      sync?: unknown,
    ): readonly [from: number, to: number] => {
      const hz = fit(rate);
      // on the beat wherever playback began
      const from = (sync !== undefined && sync !== 'off' ? fit.phase?.(hz) : null) ?? phase;
      const to = from + close((hz * count) / sampleRate, count, fit);
      phase = to - Math.floor(to);
      return [from, to];
    },
  };
}

/** The recent past of a signal. */
export function delayLine(seconds: number, sampleRate: number) {
  const size = Math.ceil(seconds * sampleRate) + 4;
  const buffer = new Float32Array(size);
  let write = 0;
  return {
    push: (x: number) => {
      buffer[write] = x;
      if (++write === size) write = 0;
    },
    /** the value `back` samples before the last one pushed; between two samples it is interpolated */
    tap: (back: number) => {
      let pos = write - 1 - Math.min(size - 3, Math.max(0, back));
      if (pos < 0) pos += size;
      // a hair below zero rounds to the size itself, which is outside
      if (pos >= size) pos = 0;
      const i = Math.floor(pos);
      const a = buffer[i] as number;
      const b = buffer[i + 1 === size ? 0 : i + 1] as number;
      return a + (b - a) * (pos - i);
    },
  };
}

/** seconds until a feedback of `amount` every `time` seconds is 60 dB down */
export const feedbackTail = (time: number, amount: number): number => {
  const share = Math.abs(amount);
  return time * (1 + (share > 0 ? Math.max(0, Math.log(0.001) / Math.log(share)) : 0));
};
