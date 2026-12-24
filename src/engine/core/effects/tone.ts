import { band, createBiquad } from '../../dsp/biquad.ts';
import { lag } from '../../dsp/dynamics.ts';
import { createFilter, filterTail, type FilterType, onePole } from '../../dsp/filter.ts';
import { midiToHz } from '../../dsp/math.ts';
import { formant } from '../../dsp/vowels.ts';
import { cycle, delayLine, type EffectDef, glides, valueOf } from './shared.ts';

const eq: EffectDef = {
  create: (sampleRate) => {
    const to = glides();
    const filters = Array.from({ length: 6 }, createBiquad);
    const [lowL, midL, highL, lowR, midR, highR] = filters as [
      (typeof filters)[0],
      (typeof filters)[0],
      (typeof filters)[0],
      (typeof filters)[0],
      (typeof filters)[0],
      (typeof filters)[0],
    ];
    return {
      process: (l, r, at, count, read) => {
        const hz = (id: string) => 2 ** to(id, Math.log2(read(id)));
        const db = (id: string) => to(id, read(id));
        const low = band('lowshelf', hz('lowFreq'), Math.SQRT1_2, db('lowGain'), sampleRate);
        const mid = band('peak', hz('midFreq'), hz('midWidth'), db('midGain'), sampleRate);
        const high = band('highshelf', hz('highFreq'), Math.SQRT1_2, db('highGain'), sampleRate);
        for (let i = at; i < at + count; i++) {
          l[i] = highL(midL(lowL(l[i] as number, low), mid), high);
          r[i] = highR(midR(lowR(r[i] as number, low), mid), high);
        }
      },
    };
  },
  tail: () => 0.1,
};

const autofilter: EffectDef = {
  create: (sampleRate, params) => {
    const left = createFilter(sampleRate);
    const right = createFilter(sampleRate);
    const to = glides();
    const lfo = cycle(sampleRate);
    const rise = 1 - lag(0.003, sampleRate);
    let level = 0;
    return {
      process: (l, r, at, count, read, fit) => {
        const [phase] = lfo.advance(read('rate'), count, fit, params().sync);
        const octaves =
          Math.log2(read('cutoff')) +
          read('depth') * Math.sin(2 * Math.PI * phase) +
          // a synth voice at full velocity is about 0.5
          read('envelope') * Math.min(1, level * 2);
        const hz = 2 ** to('hz', octaves);
        const q = to('q', read('resonance'));
        const type = params().type as FilterType;
        left.set(type, hz, q);
        right.set(type, hz, q);
        const fall = 1 - lag(read('fall'), sampleRate);
        for (let i = at; i < at + count; i++) {
          const a = l[i] as number;
          const b = r[i] as number;
          const now = Math.max(Math.abs(a), Math.abs(b));
          level += (now - level) * (now > level ? rise : fall);
          l[i] = left.next(a);
          r[i] = right.next(b);
        }
      },
    };
  },
  // at the lowest place of the movement
  tail: (p) =>
    filterTail(
      valueOf(p, 'cutoff') / 2 ** (valueOf(p, 'depth') + Math.max(0, -valueOf(p, 'envelope'))),
      valueOf(p, 'resonance'),
    ),
};

/** the formants alone are thin */
const VOWEL_GAIN = 1.8;
const vowel: EffectDef = {
  create: (sampleRate) => {
    const left = [0, 1, 2].map(() => createFilter(sampleRate));
    const right = [0, 1, 2].map(() => createFilter(sampleRate));
    const to = glides();
    return {
      process: (l, r, at, count, read) => {
        const at5 = to('vowel', read('vowel'));
        const size = to('size', read('size'));
        const q = to('sharpness', read('sharpness'));
        const wet = to('mix', read('mix'));
        const levels = [0, 1, 2].map((k) => {
          const { hz, level } = formant(at5, k, size);
          left[k]?.set('bandpass', hz, q);
          right[k]?.set('bandpass', hz, q);
          return level * VOWEL_GAIN;
        });
        for (let i = at; i < at + count; i++) {
          const a = l[i] as number;
          const b = r[i] as number;
          let outL = 0;
          let outR = 0;
          for (let k = 0; k < 3; k++) {
            const level = levels[k] as number;
            outL += (left[k] as (typeof left)[0]).next(a) * level;
            outR += (right[k] as (typeof right)[0]).next(b) * level;
          }
          l[i] = a + (outL - a) * wet;
          r[i] = b + (outR - b) * wet;
        }
      },
    };
  },
  tail: () => 0.15,
};

/** semitones of the four strings above the note */
export const CHORDS: Record<string, readonly [number, number, number, number]> = {
  unison: [0, 0.07, -0.07, 0.12],
  octaves: [0, 12, 24, 12.08],
  fifths: [0, 7, 12, 19],
  major: [0, 4, 7, 12],
  minor: [0, 3, 7, 12],
  metal: [0, 6.3, 11.4, 17.8],
};
const resonator: EffectDef = {
  create: (sampleRate, params) => {
    const to = glides();
    // the lowest note, a little out of tune, has the longest period
    const strings = [0, 1, 2, 3].map(() => delayLine(0.035, sampleRate));
    const low = [0, 0, 0, 0];
    return {
      process: (l, r, at, count, read) => {
        const wet = to('mix', read('mix'));
        const note = to('note', read('note'));
        const damp = onePole(read('tone'), sampleRate);
        const chord = CHORDS[params().chord as string] ?? [0, 0, 0, 0];
        const decay = read('decay');
        const back = [0, 0, 0, 0];
        const gain = [0, 0, 0, 0];
        for (let k = 0; k < 4; k++) {
          const period = 1 / midiToHz(note + to(`string${k}`, chord[k] as number));
          // the low-pass and the loop itself delay too: without them the string is in tune
          back[k] = Math.max(1, period * sampleRate - (1 - damp) / damp - 1);
          gain[k] = 0.001 ** (period / decay);
        }
        for (let i = at; i < at + count; i++) {
          const a = l[i] as number;
          const b = r[i] as number;
          let outL = 0;
          let outR = 0;
          for (let k = 0; k < 4; k++) {
            const string = strings[k] as (typeof strings)[0];
            const fb = gain[k] as number;
            const out = string.tap(back[k] as number);
            low[k] = (low[k] as number) + (out - (low[k] as number)) * damp;
            const v = low[k] as number;
            // less goes in the longer it rings, so that the level stays alike
            string.push((k % 2 ? b : a) * Math.sqrt(1 - fb * fb) + v * fb);
            outL += v * (k % 2 ? 0.35 : 1);
            outR += v * (k % 2 ? 1 : 0.35);
          }
          l[i] = a + (Math.tanh(outL) - a) * wet;
          r[i] = b + (Math.tanh(outR) - b) * wet;
        }
      },
    };
  },
  tail: (p) => valueOf(p, 'decay') + 0.05,
};

export const TONE = { eq, autofilter, vowel, resonator };
