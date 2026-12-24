import { onePole } from '../../dsp/filter.ts';
import { type Movement, movement } from '../../dsp/shape.ts';
import { cycle, delayLine, type EffectDef, feedbackTail, glides, valueOf } from './shared.ts';

const wave = (phase: number) => Math.sin(2 * Math.PI * phase);

/** seconds: the middle of the copies, and how far they move from it at full depth */
const CHORUS = { middle: 0.015, reach: 0.008 };
const chorus: EffectDef = {
  create: (sampleRate) => {
    const to = glides();
    const lfo = cycle(sampleRate);
    const left = delayLine(0.03, sampleRate);
    const right = delayLine(0.03, sampleRate);
    let last = NaN;
    return {
      process: (l, r, at, count, read, fit) => {
        const [from, end] = lfo.advance(read('rate'), count, fit);
        const reach = to('depth', read('depth')) * CHORUS.reach * sampleRate;
        const wet = to('mix', read('mix'));
        const middle = CHORUS.middle * sampleRate;
        const first = Number.isNaN(last) ? reach : last;
        last = reach;
        // two copies on each side, a quarter of a cycle apart
        const start = [0, 0.25, 0.5, 0.75].map((p) => middle + first * wave(from + p));
        const step = [0, 0.25, 0.5, 0.75].map(
          (p, k) => (middle + reach * wave(end + p) - (start[k] as number)) / count,
        );
        const back = (k: number, i: number) => (start[k] as number) + (step[k] as number) * i;
        for (let i = 0; i < count; i++) {
          const a = l[at + i] as number;
          const b = r[at + i] as number;
          left.push(a);
          right.push(b);
          const x = (left.tap(back(0, i)) + left.tap(back(1, i))) * 0.7;
          const y = (right.tap(back(2, i)) + right.tap(back(3, i))) * 0.7;
          l[at + i] = a + (x - a) * wet;
          r[at + i] = b + (y - b) * wet;
        }
      },
    };
  },
  tail: () => 0.03,
};

/** seconds: the shortest delay, and what full depth adds */
const FLANGER = { least: 0.0003, reach: 0.006 };
const flanger: EffectDef = {
  create: (sampleRate, params) => {
    const to = glides();
    const lfo = cycle(sampleRate);
    const lines = [delayLine(0.01, sampleRate), delayLine(0.01, sampleRate)] as const;
    const last = [NaN, NaN];
    return {
      process: (l, r, at, count, read, fit) => {
        const [, end] = lfo.advance(read('rate'), count, fit, params().sync);
        const reach = to('depth', read('depth')) * FLANGER.reach;
        const fb = to('feedback', read('feedback'));
        const wet = to('mix', read('mix'));
        for (let side = 0; side < 2; side++) {
          const x = side ? r : l;
          const line = lines[side] as (typeof lines)[0];
          const target = (FLANGER.least + (reach * (1 + wave(end + side * 0.25))) / 2) * sampleRate;
          const from = Number.isNaN(last[side]) ? target : (last[side] as number);
          last[side] = target;
          const step = (target - from) / count;
          for (let i = 0; i < count; i++) {
            const dry = x[at + i] as number;
            const out = line.tap(from + step * i);
            line.push(dry + out * fb);
            x[at + i] = dry + (out - dry) * wet;
          }
        }
      },
    };
  },
  tail: (p) => feedbackTail(FLANGER.least + FLANGER.reach, valueOf(p, 'feedback')),
};

const STAGES = 6;
/** octaves to each side at full depth */
export const PHASER_REACH = 2;
const phaser: EffectDef = {
  create: (sampleRate, params) => {
    const to = glides();
    const lfo = cycle(sampleRate);
    const memory = [new Float64Array(STAGES), new Float64Array(STAGES)] as const;
    const fed = [0, 0];
    return {
      process: (l, r, at, count, read, fit) => {
        const [phase] = lfo.advance(read('rate'), count, fit, params().sync);
        const depth = to('depth', read('depth')) * PHASER_REACH;
        const centre = to('frequency', Math.log2(read('frequency')));
        const fb = to('feedback', read('feedback'));
        const wet = to('mix', read('mix'));
        for (let side = 0; side < 2; side++) {
          const x = side ? r : l;
          const s = memory[side] as Float64Array;
          const hz = 2 ** (centre + depth * wave(phase + side * 0.25));
          const t = Math.tan((Math.PI * Math.min(hz, sampleRate * 0.45)) / sampleRate);
          const k = (t - 1) / (t + 1);
          for (let i = at; i < at + count; i++) {
            const dry = x[i] as number;
            let v = dry + (fed[side] as number) * fb;
            for (let n = 0; n < STAGES; n++) {
              const y = k * v + (s[n] as number);
              s[n] = v - k * y;
              v = y;
            }
            fed[side] = v;
            x[i] = dry + (v - dry) * wet;
          }
        }
      },
    };
  },
  tail: (p) => 0.05 + valueOf(p, 'feedback') * 0.5,
};

const tremolo: EffectDef = {
  create: (sampleRate, params) => {
    const to = glides();
    const lfo = cycle(sampleRate);
    // takes the edge off the square: about 1 ms
    const soften = onePole(300, sampleRate);
    let gainL = 1;
    let gainR = 1;
    let begun = false;
    return {
      process: (l, r, at, count, read, fit) => {
        const [from, end] = lfo.advance(read('rate'), count, fit, params().sync);
        const depth = to('depth', read('depth'));
        const offset = to('offset', read('offset') / 360);
        const shape = params().shape as Movement;
        const step = (end - from) / count;
        const level = (phase: number) => 1 - (depth * (1 - movement(shape, phase))) / 2;
        for (let i = 0; i < count; i++) {
          const a = level(from + step * i);
          const b = level(from + step * i + offset);
          if (begun) {
            gainL += (a - gainL) * soften;
            gainR += (b - gainR) * soften;
          } else {
            gainL = a;
            gainR = b;
            begun = true;
          }
          l[at + i] = (l[at + i] as number) * gainL;
          r[at + i] = (r[at + i] as number) * gainR;
        }
      },
    };
  },
  tail: () => 0,
};

const vibrato: EffectDef = {
  create: (sampleRate) => {
    const to = glides();
    const lfo = cycle(sampleRate);
    const left = delayLine(0.2, sampleRate);
    const right = delayLine(0.2, sampleRate);
    let last = NaN;
    return {
      process: (l, r, at, count, read, fit) => {
        const hz = fit(read('rate'));
        const [, end] = lfo.advance(read('rate'), count, fit);
        // the pitch follows the speed of the delay, so a slow movement needs a longer way
        const reach = to('reach', (2 ** (read('depth') / 12) - 1) / (2 * Math.PI * hz));
        const target = reach * (1 + wave(end)) * sampleRate;
        const from = Number.isNaN(last) ? target : last;
        last = target;
        const step = (target - from) / count;
        for (let i = 0; i < count; i++) {
          left.push(l[at + i] as number);
          right.push(r[at + i] as number);
          l[at + i] = left.tap(from + step * i);
          r[at + i] = right.tap(from + step * i);
        }
      },
    };
  },
  tail: (p) => (2 ** (valueOf(p, 'depth') / 12) - 1) / (Math.PI * valueOf(p, 'rate')) + 0.01,
};

export const MODULATION = { chorus, flanger, phaser, tremolo, vibrato };
