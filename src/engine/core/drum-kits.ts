import type { DrumKit, DrumPiece } from '../../project/devices/drums.ts';
import type { FilterType } from '../dsp/filter.ts';
import type { Wave } from '../dsp/oscillator.ts';

type Shape = {
  gain: number;
  /** seconds to fall by 60 dB */
  decay: number;
  /** seconds to full level; without it the layer starts at once */
  attack?: number;
  /** type, Hz, Q */
  filter?: readonly [FilterType, number, number];
};
export type Layer = Shape &
  (
    | {
        kind: 'tone';
        hz: number;
        wave?: Wave;
        /** octaves above at the start */ bend?: number;
        bendTime?: number;
      }
    /** six square waves that fit no scale: cymbals and hats */
    | { kind: 'metal'; hz: number }
    /** `repeats` bursts, 11 ms apart, before the tail: hands that do not clap together */
    | { kind: 'noise'; repeats?: number }
  );
export type Recipe = {
  layers: readonly Layer[];
  /** gain into a soft limit */
  drive?: number;
  /** resolution of old converters: bits, and Hz at which the value may change */
  crush?: readonly [bits: number, hz: number];
};

const tone = (
  hz: number,
  gain: number,
  decay: number,
  more: Partial<Extract<Layer, { kind: 'tone' }>> = {},
): Layer => ({ kind: 'tone', hz, gain, decay, ...more });
const noise = (
  gain: number,
  decay: number,
  filter: Shape['filter'],
  more: Partial<Extract<Layer, { kind: 'noise' }>> = {},
): Layer => ({ kind: 'noise', gain, decay, ...(filter ? { filter } : {}), ...more });
const metal = (hz: number, gain: number, decay: number, filter: Shape['filter']): Layer => ({
  kind: 'metal',
  hz,
  gain,
  decay,
  ...(filter ? { filter } : {}),
});

type Kit = Record<DrumPiece, Recipe>;

const analog808: Kit = {
  kick: {
    layers: [
      tone(49, 1, 0.9, { bend: 1.4, bendTime: 0.05 }),
      noise(0.25, 0.008, ['lowpass', 3000, 0.7]),
    ],
    drive: 1.4,
  },
  snare: {
    layers: [
      tone(178, 0.7, 0.14, { bend: 0.3, bendTime: 0.02 }),
      tone(331, 0.4, 0.09),
      noise(0.6, 0.22, ['highpass', 1800, 0.7]),
    ],
  },
  clap: { layers: [noise(1, 0.24, ['bandpass', 1100, 1.4], { repeats: 3 })] },
  rim: {
    layers: [
      tone(1700, 0.6, 0.035, { wave: 'triangle' }),
      tone(500, 0.5, 0.03, { wave: 'triangle' }),
    ],
    drive: 2,
  },
  closedHat: { layers: [metal(205, 1, 0.09, ['highpass', 7500, 1])] },
  openHat: { layers: [metal(205, 1, 0.55, ['highpass', 7500, 1])] },
  lowTom: {
    layers: [
      tone(82, 1, 0.45, { bend: 0.4, bendTime: 0.06 }),
      noise(0.08, 0.1, ['lowpass', 1500, 0.7]),
    ],
  },
  midTom: {
    layers: [
      tone(123, 1, 0.38, { bend: 0.4, bendTime: 0.05 }),
      noise(0.08, 0.09, ['lowpass', 1800, 0.7]),
    ],
  },
  highTom: {
    layers: [
      tone(174, 1, 0.32, { bend: 0.4, bendTime: 0.05 }),
      noise(0.08, 0.08, ['lowpass', 2200, 0.7]),
    ],
  },
  crash: {
    layers: [
      metal(205, 0.7, 1.8, ['highpass', 5000, 0.7]),
      noise(0.5, 1.1, ['highpass', 6000, 0.7]),
    ],
  },
  ride: {
    layers: [
      metal(285, 0.8, 1.2, ['bandpass', 7000, 1]),
      metal(405, 0.4, 0.15, ['bandpass', 3800, 2]),
    ],
  },
  cowbell: {
    layers: [
      tone(540, 0.6, 0.32, { wave: 'square', filter: ['bandpass', 1000, 0.8] }),
      tone(800, 0.6, 0.32, { wave: 'square', filter: ['bandpass', 1400, 0.8] }),
      tone(540, 0.4, 0.04, { wave: 'square', filter: ['bandpass', 2600, 1] }),
    ],
  },
  shaker: { layers: [noise(1, 0.08, ['highpass', 6000, 0.8], { attack: 0.015 })] },
};

const analog909: Kit = {
  kick: {
    layers: [
      tone(53, 1, 0.42, { bend: 2.2, bendTime: 0.07 }),
      noise(0.5, 0.012, ['lowpass', 6000, 0.7]),
      tone(1800, 0.25, 0.006),
    ],
    drive: 2.4,
  },
  snare: {
    layers: [
      tone(196, 0.8, 0.13, { bend: 0.9, bendTime: 0.025 }),
      tone(294, 0.4, 0.1, { bend: 0.6, bendTime: 0.02 }),
      noise(0.8, 0.2, ['highpass', 1200, 0.7]),
      noise(0.4, 0.32, ['highpass', 4500, 0.7]),
    ],
    drive: 1.3,
  },
  clap: {
    layers: [
      noise(1, 0.2, ['bandpass', 1500, 1], { repeats: 3 }),
      noise(0.3, 0.45, ['bandpass', 2200, 0.8], { attack: 0.03 }),
    ],
  },
  rim: {
    layers: [
      tone(1050, 0.6, 0.035, { wave: 'triangle' }),
      tone(445, 0.6, 0.045, { wave: 'triangle' }),
      noise(0.3, 0.01, ['highpass', 3000, 0.7]),
    ],
    drive: 2.5,
  },
  closedHat: {
    layers: [
      metal(317, 0.8, 0.08, ['highpass', 8000, 1]),
      noise(0.7, 0.06, ['highpass', 9000, 0.8]),
    ],
  },
  openHat: {
    layers: [
      metal(317, 0.8, 0.6, ['highpass', 8000, 1]),
      noise(0.7, 0.45, ['highpass', 9000, 0.8]),
    ],
  },
  lowTom: {
    layers: [
      tone(92, 1, 0.42, { bend: 0.9, bendTime: 0.05 }),
      noise(0.18, 0.05, ['lowpass', 3500, 0.7]),
    ],
    drive: 1.6,
  },
  midTom: {
    layers: [
      tone(133, 1, 0.36, { bend: 0.9, bendTime: 0.05 }),
      noise(0.18, 0.05, ['lowpass', 4000, 0.7]),
    ],
    drive: 1.6,
  },
  highTom: {
    layers: [
      tone(188, 1, 0.3, { bend: 0.9, bendTime: 0.045 }),
      noise(0.18, 0.05, ['lowpass', 4500, 0.7]),
    ],
    drive: 1.6,
  },
  crash: {
    layers: [
      metal(317, 0.5, 1.6, ['highpass', 4500, 0.7]),
      noise(0.8, 1.9, ['highpass', 5000, 0.7]),
      noise(0.4, 0.2, ['bandpass', 3000, 0.7]),
    ],
  },
  ride: {
    layers: [
      metal(385, 0.7, 1.4, ['bandpass', 8500, 0.8]),
      noise(0.25, 0.9, ['highpass', 9000, 0.7]),
      tone(3100, 0.15, 0.2),
    ],
  },
  cowbell: {
    layers: [
      tone(587, 0.6, 0.25, { wave: 'square', filter: ['bandpass', 1200, 1] }),
      tone(845, 0.6, 0.25, { wave: 'square', filter: ['bandpass', 1700, 1] }),
    ],
    drive: 1.5,
  },
  shaker: { layers: [noise(1, 0.065, ['bandpass', 8000, 1], { attack: 0.012 })] },
};

const acoustic: Kit = {
  kick: {
    layers: [
      tone(58, 1, 0.3, { bend: 0.8, bendTime: 0.03 }),
      tone(97, 0.35, 0.14, { bend: 0.5, bendTime: 0.02 }),
      noise(0.5, 0.02, ['bandpass', 2600, 0.8]),
      noise(0.25, 0.09, ['lowpass', 400, 0.7]),
    ],
    drive: 1.3,
  },
  snare: {
    layers: [
      tone(186, 0.7, 0.16, { bend: 0.25, bendTime: 0.02 }),
      tone(332, 0.35, 0.11),
      tone(488, 0.2, 0.07),
      noise(0.7, 0.24, ['bandpass', 3600, 0.4]),
      noise(0.5, 0.015, ['highpass', 2500, 0.7]),
    ],
  },
  clap: {
    layers: [
      noise(0.9, 0.12, ['bandpass', 1300, 0.9], { repeats: 2 }),
      noise(0.4, 0.09, ['bandpass', 2600, 1.2], { repeats: 3 }),
    ],
  },
  rim: {
    layers: [
      tone(820, 0.6, 0.05),
      tone(1660, 0.45, 0.03),
      noise(0.5, 0.012, ['bandpass', 3500, 0.8]),
    ],
  },
  closedHat: {
    layers: [
      metal(431, 0.5, 0.07, ['highpass', 7000, 0.7]),
      noise(0.8, 0.075, ['highpass', 7500, 0.7]),
      noise(0.4, 0.012, ['bandpass', 4500, 0.8]),
    ],
  },
  openHat: {
    layers: [
      metal(431, 0.5, 0.6, ['highpass', 6500, 0.7]),
      noise(0.8, 0.5, ['highpass', 7000, 0.7]),
    ],
  },
  lowTom: {
    layers: [
      tone(84, 1, 0.5, { bend: 0.25, bendTime: 0.05 }),
      tone(134, 0.4, 0.25),
      noise(0.3, 0.025, ['bandpass', 2000, 0.7]),
    ],
  },
  midTom: {
    layers: [
      tone(118, 1, 0.42, { bend: 0.25, bendTime: 0.05 }),
      tone(188, 0.4, 0.2),
      noise(0.3, 0.025, ['bandpass', 2300, 0.7]),
    ],
  },
  highTom: {
    layers: [
      tone(162, 1, 0.35, { bend: 0.25, bendTime: 0.045 }),
      tone(258, 0.4, 0.17),
      noise(0.3, 0.02, ['bandpass', 2600, 0.7]),
    ],
  },
  crash: {
    layers: [
      noise(0.8, 2, ['highpass', 4000, 0.6]),
      metal(523, 0.45, 2.4, ['highpass', 3500, 0.7]),
      noise(0.5, 0.35, ['bandpass', 2200, 0.6]),
    ],
  },
  ride: {
    layers: [
      metal(467, 0.5, 1.8, ['bandpass', 6500, 0.7]),
      noise(0.25, 1.1, ['highpass', 7500, 0.7]),
      tone(2740, 0.2, 0.35),
      tone(4130, 0.12, 0.25),
    ],
  },
  cowbell: {
    layers: [
      tone(562, 0.7, 0.3, { wave: 'triangle' }),
      tone(845, 0.6, 0.22, { wave: 'triangle' }),
      tone(1480, 0.25, 0.08, { wave: 'triangle' }),
    ],
    drive: 1.8,
  },
  shaker: { layers: [noise(1, 0.09, ['bandpass', 6500, 0.7], { attack: 0.025 })] },
};

/** The acoustic kit off an old sampler: dark, coarse and pushed. */
const lofi = Object.fromEntries(
  Object.entries(acoustic).map(([id, r]) => [
    id,
    {
      layers: r.layers.map((l) => ({ ...l, decay: l.decay * 0.8 })),
      drive: (r.drive ?? 1) * 1.8,
      crush: [8, 11025],
    },
  ]),
) as unknown as Kit;

/** A game console: a triangle and a coarse noise channel. */
const chipNoise = (gain: number, decay: number, hz: number, repeats?: number): Recipe => ({
  layers: [{ kind: 'noise', gain, decay, ...(repeats ? { repeats } : {}) }],
  crush: [4, hz],
});
const chipTone = (hz: number, bend: number, decay: number): Recipe => ({
  layers: [tone(hz, 1, decay, { wave: 'triangle', bend, bendTime: decay * 0.6 })],
  crush: [4, 24000],
});
const gameConsole: Kit = {
  kick: chipTone(48, 2.4, 0.2),
  snare: {
    layers: [
      { kind: 'noise', gain: 0.9, decay: 0.18 },
      tone(190, 0.6, 0.06, { wave: 'triangle', bend: 1, bendTime: 0.05 }),
    ],
    crush: [4, 12000],
  },
  clap: chipNoise(1, 0.14, 7000, 2),
  rim: { layers: [tone(880, 1, 0.03, { wave: 'square' })], crush: [4, 24000] },
  closedHat: chipNoise(1, 0.05, 32000),
  openHat: chipNoise(1, 0.28, 32000),
  lowTom: chipTone(98, 1, 0.22),
  midTom: chipTone(147, 1, 0.2),
  highTom: chipTone(220, 1, 0.18),
  crash: chipNoise(1, 0.9, 16000),
  ride: chipNoise(1, 0.4, 44000),
  cowbell: {
    layers: [tone(587, 0.5, 0.16, { wave: 'square' }), tone(880, 0.5, 0.16, { wave: 'square' })],
    crush: [4, 24000],
  },
  shaker: { layers: [{ kind: 'noise', gain: 1, decay: 0.06, attack: 0.012 }], crush: [4, 22000] },
};

export const KITS: Record<DrumKit, Kit> = {
  '808': analog808,
  '909': analog909,
  acoustic,
  lofi,
  console: gameConsole,
};
