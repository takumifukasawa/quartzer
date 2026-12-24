import { onePole } from '../../dsp/filter.ts';
import { dbToGain } from '../../dsp/math.ts';
import { crush, type Shape, shapeSample } from '../../dsp/shape.ts';
import { type EffectDef, glides, valueOf } from './shared.ts';

const crusher: EffectDef = {
  create: (sampleRate, params) => {
    const to = glides();
    // the first sample is taken at once
    let phase = 1;
    let heldL = 0;
    let heldR = 0;
    return {
      process: (l, r, at, count, read, fit) => {
        const bits = valueOf(params(), 'bits');
        const step = Math.min(1, fit(read('rate')) / sampleRate);
        const wet = to('mix', read('mix'));
        for (let i = at; i < at + count; i++) {
          const a = l[i] as number;
          const b = r[i] as number;
          if (phase >= 1) {
            phase -= 1;
            heldL = crush(a, bits);
            heldR = crush(b, bits);
          }
          phase += step;
          l[i] = a + (heldL - a) * wet;
          r[i] = b + (heldR - b) * wet;
        }
      },
    };
  },
  tail: () => 0.01,
};

const shaper: EffectDef = {
  create: (sampleRate, params) => {
    const to = glides();
    const slow = onePole(8, sampleRate);
    // rectifying moves the middle of the wave; it is taken back to zero
    let offsetL = 0;
    let offsetR = 0;
    return {
      process: (l, r, at, count, read) => {
        const shape = params().shape as Shape;
        const pre = to('amount', dbToGain(read('amount')));
        const post = to('output', dbToGain(read('output')));
        const wet = to('mix', read('mix'));
        for (let i = at; i < at + count; i++) {
          const a = l[i] as number;
          const b = r[i] as number;
          const x = shapeSample(shape, a * pre);
          const y = shapeSample(shape, b * pre);
          offsetL += (x - offsetL) * slow;
          offsetR += (y - offsetR) * slow;
          l[i] = a + ((x - offsetL) * post - a) * wet;
          r[i] = b + ((y - offsetR) * post - b) * wet;
        }
      },
    };
  },
  tail: () => 0.15,
};

export const DISTORTION = { crusher, shaper };
