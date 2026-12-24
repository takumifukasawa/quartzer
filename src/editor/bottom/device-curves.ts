import type { FilterType } from '../../engine/dsp/filter.ts';
import { dbToGain } from '../../engine/dsp/math.ts';
import { type Wave, waveSample } from '../../engine/dsp/oscillator.ts';
import { DRUM_PIECES, drumParam, type DrumPiece } from '../../project/devices/drums.ts';
import { type NumberParam, paramDef } from '../../project/params.ts';
import type { Device } from '../../project/schema.ts';
import { toPosition } from '../kit/scale.ts';
import { FILTER_RANGE, filterDb, type Point, sampled } from './curve-tools.ts';
import { drumCurve } from './drum-curves.ts';
import { EFFECT_CURVES } from './effect-curves.ts';

/** What a group of parameters shows; every effect has the graph of its own name. */
export type GraphId =
  | 'wave'
  | 'amp'
  | 'pitch'
  | 'filter'
  | 'drive'
  | 'delay'
  | 'reverb'
  | 'sample'
  | `drum-${DrumPiece}`
  | keyof typeof EFFECT_CURVES;

/** two cycles; noise takes over from the wave as it is mixed in */
function wave(d: Device): Point[] {
  const mix = Number(d.params.noise);
  let seed = 7;
  const hiss = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };
  return sampled((x) => {
    const tone = waveSample(d.params.wave as Wave, (x * 2) % 1, 0.001);
    return 0.5 + 0.42 * (tone * (1 - mix) + hiss() * mix);
  });
}

/** Attack, decay, a held part and release. Each stage is as wide as its knob is far. */
function amp(d: Device): Point[] {
  const at = (id: string) => {
    const def = paramDef(d.type, id) as NumberParam;
    return 0.02 + toPosition(def, Number(d.params[id])) * 0.28;
  };
  const sustain = Number(d.params.sustain);
  const [a, b] = [at('attack'), at('decay')];
  const release = 1 - at('release');
  const fall = (t: number) => (0.001 ** t - 0.001) / 0.999;
  const part = (from: number, to: number, f: (t: number) => number): Point[] =>
    Array.from({ length: 25 }, (_, i) => [from + ((to - from) * i) / 24, f(i / 24) * 0.92 + 0.02]);
  return [
    ...part(0, a, (t) => t),
    ...part(a, a + b, (t) => sustain + (1 - sustain) * fall(t)),
    ...part(release, 1, (t) => sustain * fall(t)),
  ];
}

/** semitones over the glide; the middle is the note itself */
function pitch(d: Device): Point[] {
  const amount = Number(d.params.pitchAmount) / 60;
  const def = paramDef(d.type, 'pitchTime') as NumberParam;
  const length = 0.05 + toPosition(def, Number(d.params.pitchTime)) * 0.95;
  return sampled((x) => 0.5 + 0.46 * amount * 0.001 ** (x / length));
}

function filter(d: Device): Point[] {
  const { low, high, floorDb, topDb } = FILTER_RANGE;
  const type = (d.params.filterType ?? d.params.type) as FilterType;
  return sampled((x) => {
    const hz = low * (high / low) ** x;
    const db = filterDb(type, Number(d.params.cutoff), Number(d.params.resonance), hz);
    return Math.min(1, Math.max(0, (db - floorDb) / (topDb - floorDb)));
  });
}

/** output level over input level, -1..1 on both axes */
function drive(d: Device): Point[] {
  const pre = dbToGain(Number(d.params.amount));
  const post = dbToGain(Number(d.params.output));
  const mix = Number(d.params.mix);
  return sampled((x) => {
    const v = x * 2 - 1;
    const y = v + (Math.tanh(v * pre) * post - v) * mix;
    return Math.min(1, Math.max(0, 0.5 + y / 2));
  });
}

/** the repeats of one click over two seconds: a spike for each */
function delay(d: Device): Point[] {
  const mix = Number(d.params.mix);
  const time = Number(d.params.time);
  const feedback = Number(d.params.feedback);
  const points: Point[] = [
    [0.01, 0],
    [0.01, 1 - mix],
    [0.01, 0],
  ];
  for (let i = 1; i <= 100 && i * time <= 2; i++) {
    const x = 0.01 + (i * time * 0.99) / 2;
    const level = mix * feedback ** (i - 1);
    if (level < 0.01) break;
    points.push([x, 0], [x, level], [x, 0]);
  }
  return [...points, [1, 0]];
}

/** the level of the room over four seconds, in dB from 0 to -60 */
function reverb(d: Device): Point[] {
  const mix = Number(d.params.mix);
  const decay = Number(d.params.decay);
  const start = mix > 0.001 ? 1 + (20 * Math.log10(mix)) / 60 : 0;
  return sampled((x) => Math.max(0, start - (x * 4) / decay));
}

/** the part of the file that is played */
function sample(d: Device): Point[] {
  const [start, end] = [Number(d.params.start), Number(d.params.end)];
  return [
    [start, 0],
    [start, 1],
    [Math.max(start, end), 1],
    [Math.max(start, end), 0],
  ];
}

const CURVES: Record<GraphId, (d: Device) => Point[]> = {
  wave,
  amp,
  pitch,
  filter,
  drive,
  delay,
  reverb,
  sample,
  ...EFFECT_CURVES,
  ...(Object.fromEntries(
    DRUM_PIECES.map(({ id }) => [`drum-${id}`, (d: Device) => drumCurve(d, id)]),
  ) as Record<`drum-${DrumPiece}`, (d: Device) => Point[]>),
};
export const deviceCurve = (id: GraphId, d: Device): Point[] => CURVES[id](d);

/** which graph a group of parameters gets, by its first parameter */
export function graphOf(device: Device, firstParam: string): GraphId | null {
  // the auto filter has the parameters of the filter, and its graph can be dragged the same way
  if (device.type === 'autofilter') return 'filter';
  if (device.type === 'drums') {
    const piece = DRUM_PIECES.find((p) => firstParam === drumParam(p.id, 'Tune'));
    return piece ? `drum-${piece.id}` : null;
  }
  if (device.type === 'sampler') return firstParam === 'mode' ? 'sample' : 'amp';
  if (device.type !== 'synth') return device.type;
  const graphs: Record<string, GraphId> = {
    wave: 'wave',
    attack: 'amp',
    pitchAmount: 'pitch',
    filterType: 'filter',
  };
  return graphs[firstParam] ?? null;
}
