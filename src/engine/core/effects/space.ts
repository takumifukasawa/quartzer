import { onePole } from '../../dsp/filter.ts';
import { delayLine, type EffectDef, feedbackTail, glides, valueOf } from './shared.ts';

const pingpong: EffectDef = {
  create: (sampleRate) => {
    const to = glides();
    const left = delayLine(2.1, sampleRate);
    const right = delayLine(2.1, sampleRate);
    let lowL = 0;
    let lowR = 0;
    let length = NaN;
    return {
      process: (l, r, at, count, read) => {
        const wet = to('mix', read('mix'));
        const fb = to('feedback', read('feedback'));
        const tone = onePole(read('tone'), sampleRate);
        const target = read('time') * sampleRate - 1;
        if (Number.isNaN(length)) length = target;
        for (let i = at; i < at + count; i++) {
          // tape-like glide to a new time instead of a jump
          length += (target - length) * 0.0005;
          if (Math.abs(target - length) < 0.001) length = target;
          const a = l[i] as number;
          const b = r[i] as number;
          const outL = left.tap(length);
          const outR = right.tap(length);
          lowL += (outL - lowL) * tone;
          lowR += (outR - lowR) * tone;
          left.push((a + b) * 0.5 + lowR * fb);
          right.push(lowL * fb);
          l[i] = a + (outL - a) * wet;
          r[i] = b + (outR - b) * wet;
        }
      },
    };
  },
  tail: (p) => feedbackTail(valueOf(p, 'time'), valueOf(p, 'feedback')),
};

export const SPACE = { pingpong };
