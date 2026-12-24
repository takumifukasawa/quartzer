import type { DeviceType, ParamValue } from '../project/params.ts';

export type Chain = {
  section: 'Place' | 'Voice & machine' | 'Impact & weapon' | 'Magic' | 'Music';
  label: string;
  description: string;
  /** in order; parameters that are not given have their default */
  devices: readonly { type: DeviceType; params: Record<string, ParamValue> }[];
};
const d = (type: DeviceType, params: Record<string, ParamValue> = {}) => ({ type, params });

/** Effects that belong together for one purpose, mostly in games. Added as ordinary devices. */
export const CHAINS = {
  underwater: {
    section: 'Place',
    label: 'Underwater',
    description: 'Dull, wavering and close',
    devices: [
      d('filter', { type: 'lowpass', cutoff: 650, resonance: 1.4 }),
      d('vibrato', { rate: 0.9, depth: 0.35 }),
      d('reverb', { decay: 1.8, tone: 1200, mix: 0.3 }),
    ],
  },
  cave: {
    section: 'Place',
    label: 'Cave',
    description: 'Long dark room with echoes from both sides',
    devices: [
      d('pingpong', { time: 0.23, feedback: 0.45, tone: 2200, mix: 0.22 }),
      d('reverb', { decay: 4.5, tone: 2600, mix: 0.4 }),
    ],
  },
  room: {
    section: 'Place',
    label: 'Small room',
    description: 'A short hard room around a dry sound',
    devices: [
      d('widener', { amount: 0.35, lowCut: 300 }),
      d('reverb', { decay: 0.35, tone: 7000, mix: 0.25 }),
    ],
  },
  distance: {
    section: 'Place',
    label: 'Far away',
    description: 'Quiet, without highs, more room than sound',
    devices: [
      d('eq', { lowGain: -5, lowFreq: 200, highGain: -14, highFreq: 2500 }),
      d('reverb', { decay: 2.8, tone: 2000, mix: 0.6 }),
      d('utility', { gain: -8 }),
    ],
  },
  wall: {
    section: 'Place',
    label: 'Behind a wall',
    description: 'Only the lows come through',
    devices: [
      d('filter', { type: 'lowpass', cutoff: 320, resonance: 0.7 }),
      d('eq', { lowGain: 4, lowFreq: 120 }),
    ],
  },
  radio: {
    section: 'Voice & machine',
    label: 'Radio',
    description: 'Narrow, distorted and even: walkie-talkies and announcements',
    devices: [
      d('filter', { type: 'highpass', cutoff: 500, resonance: 1 }),
      d('compressor', { threshold: -30, ratio: 8, attack: 0.002, release: 0.08, makeup: 10 }),
      d('shaper', { shape: 'clip', amount: 10, output: -7 }),
      d('crusher', { bits: 10, rate: 11025 }),
      d('filter', { type: 'lowpass', cutoff: 3000, resonance: 1.2 }),
    ],
  },
  robot: {
    section: 'Voice & machine',
    label: 'Robot',
    description: 'Metallic and flat',
    devices: [
      d('ringmod', { wave: 'triangle', frequency: 70, mix: 0.7 }),
      d('flanger', { rate: 0.1, depth: 0.25, feedback: 0.75, mix: 0.45 }),
      d('compressor', { threshold: -24, ratio: 6, makeup: 5 }),
    ],
  },
  monster: {
    section: 'Voice & machine',
    label: 'Monster',
    description: 'An octave down, with a large throat',
    devices: [
      d('pitchshift', { pitch: -12, grain: 0.07, mix: 0.8 }),
      d('vowel', { vowel: 0.4, size: -5, sharpness: 5, mix: 0.6 }),
      d('drive', { amount: 14, output: -6 }),
      d('eq', { lowGain: 7, lowFreq: 140, highGain: -4 }),
    ],
  },
  console: {
    section: 'Voice & machine',
    label: 'Old console',
    description: 'Few bits and a low sample rate',
    devices: [
      d('crusher', { bits: 4, rate: 11025 }),
      d('filter', { type: 'lowpass', cutoff: 7000, resonance: 0.7 }),
    ],
  },
  impact: {
    section: 'Impact & weapon',
    label: 'Big impact',
    description: 'A harder hit with more weight',
    devices: [
      d('transient', { attack: 9, sustain: 4 }),
      d('eq', { lowGain: 8, lowFreq: 110, midGain: -3, midFreq: 500 }),
      d('drive', { amount: 9, output: -4 }),
      d('limiter', { gain: 3, ceiling: -1 }),
    ],
  },
  tight: {
    section: 'Impact & weapon',
    label: 'Short and tight',
    description: 'Cuts the tail: steps, clicks, buttons',
    devices: [
      d('transient', { attack: 6, sustain: -15 }),
      d('gate', { threshold: -30, hold: 0.01, release: 0.03 }),
    ],
  },
  laser: {
    section: 'Impact & weapon',
    label: 'Sci-fi weapon',
    description: 'Metal sweep with a trail',
    devices: [
      d('freqshift', { shift: 180, mix: 0.5 }),
      d('flanger', { rate: 1.2, depth: 0.9, feedback: 0.8, mix: 0.5 }),
      d('pingpong', { time: 0.09, feedback: 0.45, tone: 6000, mix: 0.25 }),
      d('limiter', { ceiling: -2 }),
    ],
  },
  spell: {
    section: 'Magic',
    label: 'Spell',
    description: 'Rings on in fifths, wide and shining',
    devices: [
      d('resonator', { chord: 'fifths', note: 72, decay: 1.6, tone: 9000, mix: 0.45 }),
      d('chorus', { rate: 0.8, depth: 0.6, mix: 0.5 }),
      d('pingpong', { time: 0.17, feedback: 0.5, tone: 8000, mix: 0.25 }),
      d('reverb', { decay: 3, tone: 9000, mix: 0.35 }),
      d('utility', { gain: 9 }),
    ],
  },
  dream: {
    section: 'Magic',
    label: 'Dream',
    description: 'Soft and slowly turning: memories, menus',
    devices: [
      d('phaser', { rate: 0.2, depth: 0.7, frequency: 1200, feedback: 0.5, mix: 0.5 }),
      d('chorus', { rate: 0.35, depth: 0.7, mix: 0.6 }),
      d('reverb', { decay: 5, tone: 4500, mix: 0.45 }),
      d('utility', { gain: 7 }),
    ],
  },
  curse: {
    section: 'Magic',
    label: 'Curse',
    description: 'Low, out of tune and restless',
    devices: [
      d('freqshift', { shift: -45, mix: 0.5 }),
      d('resonator', { chord: 'metal', note: 41, decay: 1.8, tone: 3000, mix: 0.4 }),
      d('tremolo', { shape: 'triangle', rate: 7, depth: 0.5, offset: 90 }),
      d('reverb', { decay: 3.5, tone: 1800, mix: 0.4 }),
      d('utility', { gain: 7 }),
    ],
  },
  tape: {
    section: 'Music',
    label: 'Worn tape',
    description: 'Lo-fi: wavering, dull, warm',
    devices: [
      d('vibrato', { rate: 0.7, depth: 0.12 }),
      d('drive', { amount: 8, output: -5 }),
      d('crusher', { bits: 12, rate: 24000 }),
      d('eq', { lowGain: 2, highGain: -9, highFreq: 4500 }),
    ],
  },
  dense: {
    section: 'Music',
    label: 'Dense and even',
    description: 'Compressor, a little saturation and a limiter',
    devices: [
      d('compressor', { threshold: -24, ratio: 3, attack: 0.02, release: 0.15, makeup: 5 }),
      d('drive', { amount: 4, output: -2, mix: 0.4 }),
      d('limiter', { gain: 2, ceiling: -1 }),
    ],
  },
  wobble: {
    section: 'Music',
    label: 'Wobble bass',
    description: 'A filter that opens and closes, then distortion',
    devices: [
      d('autofilter', { type: 'lowpass', cutoff: 500, resonance: 5, depth: 2.2, sync: '1/8' }),
      d('shaper', { shape: 'sine', amount: 8, output: -7 }),
      d('compressor', { threshold: -20, ratio: 4, makeup: 3 }),
    ],
  },
} as const satisfies Record<string, Chain>;

export type ChainId = keyof typeof CHAINS;
export const CHAIN_IDS = Object.keys(CHAINS) as ChainId[];
