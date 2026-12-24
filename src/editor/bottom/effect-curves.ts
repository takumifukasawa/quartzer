import { band, bandDb } from '../../engine/dsp/biquad.ts';
import { reduction } from '../../engine/dsp/dynamics.ts';
import { crush, type Movement, movement, type Shape, shapeSample } from '../../engine/dsp/shape.ts';
import { formant } from '../../engine/dsp/vowels.ts';
import { dbToGain } from '../../engine/dsp/math.ts';
import type { Device } from '../../project/schema.ts';
import { FILTER_RANGE, filterDb, type Point, sampled } from './curve-tools.ts';

const RATE = 48000;
const n = (d: Device, id: string) => Number(d.params[id]);
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const bipolar = (v: number) => clamp(0.5 + v / 2);
const hzAt = (x: number) => FILTER_RANGE.low * (FILTER_RANGE.high / FILTER_RANGE.low) ** x;
/** -60..0 dB on both axes */
const transfer = (out: (level: number) => number): Point[] =>
  sampled((x) => clamp(1 + out(x * 60 - 60) / 60));
/** partials of a tone as spikes, 0..1 from `position` */
const partials = (position: (k: number) => number): Point[] => {
  const spikes = [1, 2, 3, 4, 5]
    .map((k) => [position(k), 0.95 / k ** 0.6] as const)
    .filter(([x]) => x > 0 && x < 1)
    .sort((a, b) => a[0] - b[0]);
  return [
    [0, 0],
    ...spikes.flatMap(([x, y]): Point[] => [
      [x, 0],
      [x, y],
      [x, 0],
    ]),
    [1, 0],
  ];
};
/** a movement over two seconds, or over eight cycles when it is fast */
const swing = (d: Device, value: (phase: number) => number): Point[] => {
  const cycles = Math.min(8, n(d, 'rate') * 2);
  return sampled((x) => clamp(value(x * cycles)));
};
const sine = (phase: number) => Math.sin(2 * Math.PI * phase);

/** Curves of the effects, from the same formulas as `engine/core/effects/`. */
export const EFFECT_CURVES = {
  eq: (d: Device) => {
    const bands = [
      band('lowshelf', n(d, 'lowFreq'), Math.SQRT1_2, n(d, 'lowGain'), RATE),
      band('peak', n(d, 'midFreq'), n(d, 'midWidth'), n(d, 'midGain'), RATE),
      band('highshelf', n(d, 'highFreq'), Math.SQRT1_2, n(d, 'highGain'), RATE),
    ];
    return sampled((x) => {
      const db = bands.reduce((sum, k) => sum + bandDb(k, hzAt(x), RATE), 0);
      return clamp(0.5 + db / 52);
    });
  },
  vowel: (d: Device) => {
    const formants = [0, 1, 2].map((i) => formant(n(d, 'vowel'), i, n(d, 'size')));
    return sampled((x) => {
      const power = formants.reduce(
        (sum, f) =>
          sum + (f.level * dbToGain(filterDb('bandpass', f.hz, n(d, 'sharpness'), hzAt(x)))) ** 2,
        0,
      );
      return clamp(0.95 + (10 * Math.log10(power + 1e-9)) / 36);
    });
  },
  /** the strings over two seconds */
  resonator: (d: Device) =>
    sampled((x) => 0.5 + 0.48 * Math.cos(x * 90) * 0.001 ** ((x * 2) / n(d, 'decay'))),
  compressor: (d: Device) =>
    transfer(
      (level) => level - reduction(level, n(d, 'threshold'), n(d, 'ratio')) + n(d, 'makeup'),
    ),
  limiter: (d: Device) => transfer((level) => Math.min(n(d, 'ceiling'), level + n(d, 'gain'))),
  gate: (d: Device) => transfer((level) => (level < n(d, 'threshold') ? -60 : level)),
  /** a hit and its body */
  transient: (d: Device) =>
    sampled((x) => {
      const db = n(d, 'attack') * Math.exp(-x * 14) + n(d, 'sustain') * (1 - Math.exp(-x * 3));
      return clamp(0.45 * Math.min(1, x * 60) * Math.exp(-x * 2.5) * dbToGain(db + n(d, 'output')));
    }),
  crusher: (d: Device) => {
    // a wave of 200 Hz: at most 60 samples of it can be told apart here
    const hold = Math.max(1 / 60, 200 / n(d, 'rate') / 2);
    return sampled((x) => bipolar(0.9 * crush(sine(Math.floor(x / hold) * hold), n(d, 'bits'))));
  },
  shaper: (d: Device) => {
    const pre = dbToGain(n(d, 'amount'));
    const post = dbToGain(n(d, 'output'));
    return sampled((x) => {
      const v = x * 2 - 1;
      return bipolar(v + (shapeSample(d.params.shape as Shape, v * pre) * post - v) * n(d, 'mix'));
    });
  },
  chorus: (d: Device) => swing(d, (p) => 0.5 + 0.46 * n(d, 'depth') * sine(p)),
  flanger: (d: Device) => swing(d, (p) => 0.04 + 0.46 * n(d, 'depth') * (1 + sine(p))),
  phaser: (d: Device) => {
    const centre = Math.log2(n(d, 'frequency') / FILTER_RANGE.low) / Math.log2(1000);
    return swing(d, (p) => centre + ((2 * n(d, 'depth')) / Math.log2(1000)) * sine(p));
  },
  tremolo: (d: Device) =>
    swing(
      d,
      (p) =>
        0.02 + 0.94 * (1 - (n(d, 'depth') * (1 - movement(d.params.shape as Movement, p))) / 2),
    ),
  vibrato: (d: Device) => swing(d, (p) => 0.5 + 0.24 * n(d, 'depth') * sine(p)),
  /** partials of 400 Hz up to 4 kHz */
  freqshift: (d: Device) => partials((k) => Math.abs(k * 400 + n(d, 'shift')) / 4000),
  pitchshift: (d: Device) => partials((k) => (k * 400 * 2 ** (n(d, 'pitch') / 12)) / 4000),
  ringmod: (d: Device) => {
    const cycles = 1 + 11 * (Math.log(n(d, 'frequency')) / Math.log(8000));
    return sampled((x) => {
      const gain = 1 + (movement(d.params.wave as Movement, x * cycles) - 1) * n(d, 'mix');
      return bipolar(0.92 * sine(x * 2) * gain);
    });
  },
  /** echoes over two seconds: left up, right down */
  pingpong: (d: Device) => {
    const points: Point[] = [[0, 0.5]];
    for (let i = 1; i <= 100 && i * n(d, 'time') <= 2; i++) {
      const x = (i * n(d, 'time')) / 2;
      const level = n(d, 'mix') * n(d, 'feedback') ** (i - 1);
      if (level < 0.01) break;
      points.push([x, 0.5], [x, 0.5 + (i % 2 ? 0.48 : -0.48) * level], [x, 0.5]);
    }
    return [...points, [1, 0.5]] as Point[];
  },
  /** the sound between the left and the right edge */
  widener: (d: Device) => spread(0.08 + 0.4 * n(d, 'amount'), 0.9),
  utility: (d: Device) => spread(0.02 + 0.23 * n(d, 'width'), 0.4 * dbToGain(n(d, 'gain'))),
};
const spread = (width: number, height: number): Point[] =>
  sampled((x) => clamp(height * Math.exp(-(((x - 0.5) / width) ** 4))));
