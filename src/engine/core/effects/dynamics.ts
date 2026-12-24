import { lag, reduction } from '../../dsp/dynamics.ts';
import { dbToGain } from '../../dsp/math.ts';
import { type EffectDef, glides } from './shared.ts';

const louder = (a: number, b: number) => Math.max(Math.abs(a), Math.abs(b));

const compressor: EffectDef = {
  create: (sampleRate) => {
    const to = glides();
    /** dB turned down now */
    let down = 0;
    return {
      process: (l, r, at, count, read) => {
        const threshold = to('threshold', read('threshold'));
        const ratio = to('ratio', read('ratio'));
        const makeup = to('makeup', dbToGain(read('makeup')));
        const wet = to('mix', read('mix'));
        const attack = lag(read('attack'), sampleRate);
        const release = lag(read('release'), sampleRate);
        for (let i = at; i < at + count; i++) {
          const a = l[i] as number;
          const b = r[i] as number;
          const level = 20 * Math.log10(louder(a, b) + 1e-9);
          const target = reduction(level, threshold, ratio);
          down = target + (down - target) * (target > down ? attack : release);
          const gain = 1 + (10 ** (-down / 20) * makeup - 1) * wet;
          l[i] = a * gain;
          r[i] = b * gain;
        }
      },
    };
  },
  tail: () => 0,
};

const limiter: EffectDef = {
  create: (sampleRate) => {
    const to = glides();
    let peak = 0;
    return {
      process: (l, r, at, count, read) => {
        const gain = to('gain', dbToGain(read('gain')));
        const ceiling = to('ceiling', dbToGain(read('ceiling')));
        const release = lag(read('release'), sampleRate);
        for (let i = at; i < at + count; i++) {
          const a = (l[i] as number) * gain;
          const b = (r[i] as number) * gain;
          const now = louder(a, b);
          // up at once, so that nothing passes over the ceiling and there is no delay
          peak = now > peak ? now : now + (peak - now) * release;
          const turn = peak > ceiling ? ceiling / peak : 1;
          l[i] = a * turn;
          r[i] = b * turn;
        }
      },
    };
  },
  tail: () => 0,
};

/** once open it stays open until the level is this much below the threshold */
const HYSTERESIS = dbToGain(-4);
const gate: EffectDef = {
  create: (sampleRate) => {
    const fall = lag(0.01, sampleRate);
    let level = 0;
    let gain = 0;
    let open = false;
    let held = 0;
    return {
      process: (l, r, at, count, read) => {
        const threshold = dbToGain(read('threshold'));
        const attack = lag(read('attack') / 3, sampleRate);
        const release = lag(read('release') / 3, sampleRate);
        const hold = read('hold') * sampleRate;
        for (let i = at; i < at + count; i++) {
          const a = l[i] as number;
          const b = r[i] as number;
          const now = louder(a, b);
          level = now > level ? now : level * fall;
          if (level > threshold) {
            open = true;
            held = hold;
          } else if (level <= threshold * HYSTERESIS && held-- <= 0) open = false;
          const target = open ? 1 : 0;
          gain = target + (gain - target) * (open ? attack : release);
          l[i] = a * gain;
          r[i] = b * gain;
        }
      },
    };
  },
  tail: () => 0,
};

/** Follows a level: up and down with their own speed. */
const follower = (up: number, down: number) => {
  let v = 0;
  return (x: number) => (v = x + (v - x) * (x > v ? up : down));
};
const transient: EffectDef = {
  create: (sampleRate) => {
    const to = glides();
    const quick = follower(lag(0.0005, sampleRate), lag(0.05, sampleRate));
    const slow = follower(lag(0.02, sampleRate), lag(0.05, sampleRate));
    const long = follower(lag(0.0005, sampleRate), lag(0.5, sampleRate));
    return {
      process: (l, r, at, count, read) => {
        const attack = to('attack', read('attack'));
        const sustain = to('sustain', read('sustain'));
        const output = to('output', dbToGain(read('output')));
        for (let i = at; i < at + count; i++) {
          const a = l[i] as number;
          const b = r[i] as number;
          const now = louder(a, b);
          const q = quick(now) + 1e-6;
          // 0..1: how much of the level is new, and how far it has fallen since
          const fresh = Math.max(0, 1 - (slow(q) + 1e-6) / q);
          const past = Math.max(0, 1 - q / (long(now) + 1e-6));
          const gain = 10 ** ((attack * fresh + sustain * past) / 20) * output;
          l[i] = a * gain;
          r[i] = b * gain;
        }
      },
    };
  },
  tail: () => 0,
};

export const DYNAMICS = { compressor, limiter, gate, transient };
