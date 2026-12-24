import { onePole } from '../../dsp/filter.ts';
import { dbToGain } from '../../dsp/math.ts';
import { delayLine, type EffectDef, glides } from './shared.ts';

/** seconds; all-passes that blur the middle into something unlike it */
const BLUR = [0.0031, 0.0053, 0.0089] as const;
const widener: EffectDef = {
  create: (sampleRate) => {
    const to = glides();
    const lines = BLUR.map((s) => delayLine(s, sampleRate));
    const back = BLUR.map((s) => Math.round(s * sampleRate) - 1);
    let low = 0;
    return {
      process: (l, r, at, count, read) => {
        const amount = to('amount', read('amount'));
        const cut = onePole(read('lowCut'), sampleRate);
        for (let i = at; i < at + count; i++) {
          const a = l[i] as number;
          const b = r[i] as number;
          let v = (a + b) * 0.5;
          for (let k = 0; k < BLUR.length; k++) {
            const line = lines[k] as (typeof lines)[0];
            const old = line.tap(back[k] as number);
            const into = v + old * 0.5;
            line.push(into);
            v = old - into * 0.5;
          }
          low += (v - low) * cut;
          // opposite on the two sides: it cancels in mono
          const side = (v - low) * amount;
          l[i] = a + side;
          r[i] = b - side;
        }
      },
    };
  },
  tail: () => 0.1,
};

const utility: EffectDef = {
  create: () => {
    const to = glides();
    return {
      process: (l, r, at, count, read) => {
        const gain = to('gain', dbToGain(read('gain')));
        const width = to('width', read('width'));
        for (let i = at; i < at + count; i++) {
          const a = l[i] as number;
          const b = r[i] as number;
          const mid = (a + b) * 0.5;
          const side = (a - b) * 0.5 * width;
          l[i] = (mid + side) * gain;
          r[i] = (mid - side) * gain;
        }
      },
    };
  },
  tail: () => 0,
};

export const STEREO = { widener, utility };
