import { createFilter, type FilterType, onePole } from '../dsp/filter.ts';
import { dbToGain } from '../dsp/math.ts';
import type { PlanParams } from './plan.ts';

/** The value of a parameter now: automation where there is some, else the device value. */
export type Read = (param: string) => number;

/** A stereo effect. `process` works in place on `n` samples from `at`. */
export type Effect = {
  process: (l: Float32Array, r: Float32Array, at: number, n: number, read: Read) => void;
};
type EffectDef = {
  create: (sampleRate: number, params: () => PlanParams) => Effect;
  /** seconds until its output is below -60 dB after the input stops */
  tail: (params: PlanParams) => number;
};

const n = (p: PlanParams, id: string) => p[id] as number;
/** per block of 32 samples: about 5 ms */
const SMOOTH = 0.13;

/** A parameter that glides to its value, starting on it. */
function glide() {
  let v = NaN;
  return (target: number) => {
    v = Number.isNaN(v) ? target : v + (target - v) * SMOOTH;
    return v;
  };
}

const filter: EffectDef = {
  create: (sampleRate, params) => {
    const left = createFilter(sampleRate);
    const right = createFilter(sampleRate);
    const octave = glide();
    return {
      process: (l, r, at, count, read) => {
        const hz = 2 ** octave(Math.log2(read('cutoff')));
        const type = params().type as FilterType;
        left.set(type, hz, read('resonance'));
        right.set(type, hz, read('resonance'));
        for (let i = at; i < at + count; i++) {
          l[i] = left.next(l[i] as number);
          r[i] = right.next(r[i] as number);
        }
      },
    };
  },
  tail: () => 0.1,
};

const drive: EffectDef = {
  create: () => {
    const amount = glide();
    const output = glide();
    const mix = glide();
    return {
      process: (l, r, at, count, read) => {
        const pre = amount(dbToGain(read('amount')));
        const post = output(dbToGain(read('output')));
        const wet = mix(read('mix'));
        for (let i = at; i < at + count; i++) {
          const a = l[i] as number;
          const b = r[i] as number;
          l[i] = a + (Math.tanh(a * pre) * post - a) * wet;
          r[i] = b + (Math.tanh(b * pre) * post - b) * wet;
        }
      },
    };
  },
  tail: () => 0,
};

const MAX_DELAY_SECONDS = 2.1;
const delay: EffectDef = {
  create: (sampleRate) => {
    const size = Math.ceil(MAX_DELAY_SECONDS * sampleRate) + 2;
    const bufL = new Float32Array(size);
    const bufR = new Float32Array(size);
    let write = 0;
    let lowL = 0;
    let lowR = 0;
    let length = NaN;
    const mix = glide();
    const feedback = glide();
    const tap = (buf: Float32Array, back: number) => {
      let pos = write - back;
      if (pos < 0) pos += size;
      const i = Math.floor(pos);
      const a = buf[i] as number;
      const b = buf[i + 1 === size ? 0 : i + 1] as number;
      return a + (b - a) * (pos - i);
    };
    return {
      process: (l, r, at, count, read) => {
        const wet = mix(read('mix'));
        const fb = feedback(read('feedback'));
        const tone = onePole(read('tone'), sampleRate);
        const target = read('time') * sampleRate;
        if (Number.isNaN(length)) length = target;
        for (let i = at; i < at + count; i++) {
          // tape-like glide to a new time instead of a jump
          length += (target - length) * 0.0005;
          if (Math.abs(target - length) < 0.001) length = target;
          const outL = tap(bufL, length);
          const outR = tap(bufR, length);
          lowL += (outL - lowL) * tone;
          lowR += (outR - lowR) * tone;
          const a = l[i] as number;
          const b = r[i] as number;
          bufL[write] = a + lowL * fb;
          bufR[write] = b + lowR * fb;
          if (++write === size) write = 0;
          l[i] = a + (outL - a) * wet;
          r[i] = b + (outR - b) * wet;
        }
      },
    };
  },
  tail: (p) => {
    const fb = n(p, 'feedback');
    const repeats = fb > 0 ? Math.log(0.001) / Math.log(fb) : 0;
    return n(p, 'time') * (1 + Math.max(0, repeats));
  },
};

/** delay lines of the room, seconds: no common factors, so the echoes do not line up */
const ROOM = [0.0297, 0.0371, 0.0411, 0.0437, 0.0533, 0.0617, 0.0683, 0.0797] as const;
const reverb: EffectDef = {
  // feedback delay network: eight lines mixed by a Householder matrix
  create: (sampleRate) => {
    const lines = ROOM.map((s) => new Float32Array(Math.round(s * sampleRate)));
    const at8 = new Int32Array(8);
    const low = new Float64Array(8);
    const gains = new Float64Array(8);
    const mix = glide();
    return {
      process: (l, r, at, count, read) => {
        const wet = mix(read('mix'));
        const tone = onePole(read('tone'), sampleRate);
        const decay = read('decay');
        for (let k = 0; k < 8; k++) gains[k] = 0.001 ** ((ROOM[k] as number) / decay);
        for (let i = at; i < at + count; i++) {
          const a = l[i] as number;
          const b = r[i] as number;
          let sum = 0;
          for (let k = 0; k < 8; k++) {
            const line = lines[k] as Float32Array;
            const out = line[at8[k] as number] as number;
            low[k] = (low[k] as number) + (out - (low[k] as number)) * tone;
            sum += low[k] as number;
          }
          let outL = 0;
          let outR = 0;
          for (let k = 0; k < 8; k++) {
            const v = low[k] as number;
            const line = lines[k] as Float32Array;
            const pos = at8[k] as number;
            const input = k % 2 === 0 ? a : b;
            line[pos] = input * 0.5 + (v - sum * 0.25) * (gains[k] as number);
            at8[k] = pos + 1 === line.length ? 0 : pos + 1;
            const sign = k % 4 < 2 ? 1 : -1;
            if (k % 2 === 0) outL += v * sign;
            else outR += v * sign;
          }
          l[i] = a + (outL * 0.7 - a) * wet;
          r[i] = b + (outR * 0.7 - b) * wet;
        }
      },
    };
  },
  tail: (p) => n(p, 'decay') + 0.1,
};

/** DSP of each effect in the device table (`project/params.ts`). */
export const EFFECTS: Readonly<Record<string, EffectDef>> = { filter, drive, delay, reverb };
