import { type DrumKit, type DrumPiece, drumAt, drumParam } from '../../project/devices/drums.ts';
import { createFilter, onePole } from '../dsp/filter.ts';
import { dbToGain, decayFactor } from '../dsp/math.ts';
import { createNoise, waveSample } from '../dsp/oscillator.ts';
import { KITS, type Layer } from './drum-kits.ts';
import { KIT_GAINS } from './drum-levels.ts';
import { createDrumSampleVoice, drumSampleSeconds } from './drum-samples.ts';
import { soundAt } from './layers.ts';
import type { PlanEvent, PlanParams, PlanSounds } from './plan.ts';
import type { Voice } from './synth.ts';

/** the same headroom as a voice of the synth */
const VOICE_GAIN = 0.5;
/** ratios of the six squares of a cymbal */
const METAL = [1, 1.483, 1.8, 2.546, 2.63, 3.897];
const REPEAT_SECONDS = 0.011;
const CUT_SECONDS = 0.005;
const SPLIT_HZ = 2500;

type Source = { next: () => number; done: () => boolean };

function createLayer(
  sr: number,
  layer: Layer,
  ratio: number,
  length: number,
  seed: number,
): Source {
  const random = createNoise(seed);
  const filter = layer.filter ? createFilter(sr) : null;
  if (filter && layer.filter) {
    const [type, hz, q] = layer.filter;
    filter.set(type, hz * ratio, q);
  }
  // clicks and bursts stay as short as they are: they are the stroke, not the ringing
  const seconds = layer.decay < 0.03 ? layer.decay : layer.decay * length;
  const fall = decayFactor(seconds, sr);
  // half a millisecond at least, which is a snap and not a click of the converter
  const attack = Math.max(1, Math.round((layer.attack ?? 0.0005) * sr));
  const every = Math.round(REPEAT_SECONDS * sr);
  let bursts = layer.kind === 'noise' ? (layer.repeats ?? 0) : 0;
  let frame = 0;
  let level = 1;
  let phase = 0;
  const steps =
    layer.kind === 'metal' ? METAL.map((m) => Math.min(0.45, (layer.hz * ratio * m) / sr)) : [];
  const burstFall = decayFactor(REPEAT_SECONDS * 1.6, sr, 0.03);
  const phases = METAL.map((_, i) => (i * 0.37) % 1);
  let bend = layer.kind === 'tone' ? (layer.bend ?? 0) : 0;
  const bendFall = layer.kind === 'tone' ? decayFactor(layer.bendTime ?? 0.05, sr) : 1;

  const raw = () => {
    if (layer.kind === 'noise') return random();
    if (layer.kind === 'tone') {
      // the end of the glide is below a cent
      const hz = bend > 0.0005 ? layer.hz * ratio * 2 ** bend : layer.hz * ratio;
      const inc = Math.min(0.45, hz / sr);
      bend *= bendFall;
      const x = waveSample(layer.wave ?? 'sine', phase, inc);
      phase += inc;
      if (phase >= 1) phase -= 1;
      return x;
    }
    let sum = 0;
    for (let i = 0; i < METAL.length; i++) {
      const inc = steps[i] as number;
      const at = phases[i] as number;
      sum += waveSample('square', at, inc);
      phases[i] = at + inc >= 1 ? at + inc - 1 : at + inc;
    }
    return sum / METAL.length;
  };
  const done = () => bursts === 0 && level <= 0.001;
  return {
    next: () => {
      if (done()) return 0;
      const x = filter ? filter.next(raw()) : raw();
      const rise = frame < attack ? frame / attack : 1;
      // bent so that it reaches exactly zero at the end
      const y = x * rise * Math.max(0, (level - 0.001) / 0.999) * layer.gain;
      frame += 1;
      if (bursts > 0) {
        level *= burstFall;
        if (frame % every === 0) {
          bursts -= 1;
          level = 1;
        }
      } else if (frame > attack) level *= fall;
      return y;
    },
    done,
  };
}

/** One stroke. It plays to its own end whatever the length of the note is. */
export function createDrumVoice(
  sampleRate: number,
  event: PlanEvent,
  params: PlanParams,
  sounds?: PlanSounds,
): Voice | null {
  const piece = drumAt(event.pitch)?.id;
  if (!piece) return null;
  // a closed hat ends an open one, and every other piece only itself
  const choke = piece === 'openHat' || piece === 'closedHat' ? 'hat' : piece;
  const sample = soundAt(sounds, piece, event.velocity);
  if (sample) {
    const voice = createDrumSampleVoice(sampleRate, event, params, piece, sample);
    return voice && { ...voice, choke };
  }
  const kit = params.kit as DrumKit;
  const recipe = KITS[kit][piece];
  const num = (knob: 'Tune' | 'Decay' | 'Tone' | 'Level') =>
    params[drumParam(piece, knob)] as number;
  const ratio = 2 ** (num('Tune') / 12);
  const tone = num('Tone');
  const layers = recipe.layers.map((l, i) =>
    createLayer(sampleRate, l, ratio, num('Decay'), event.noiseSeed + i * 7919),
  );
  const velocity = (event.velocity / 127) ** 2;
  const gain = KIT_GAINS[kit][piece] * dbToGain(num('Level')) * velocity * VOICE_GAIN;
  const drive = recipe.drive ?? 0;
  const steps = recipe.crush ? 2 ** (recipe.crush[0] - 1) : 0;
  const every = recipe.crush ? Math.min(1, (recipe.crush[1] * ratio) / sampleRate) : 1;
  const split = onePole(SPLIT_HZ, sampleRate);
  const cutFrames = Math.max(1, Math.round(CUT_SECONDS * sampleRate));
  let low = 0;
  let clock = 1;
  let heldValue = 0;
  let cutting = -1;
  let ended = false;

  return {
    key: event.key,
    choke,
    render: (out, at, n) => {
      for (let i = 0; i < n && !ended; i++) {
        let x = 0;
        for (const l of layers) x += l.next();
        if (drive) x = Math.tanh(x * drive);
        if (steps) {
          clock += every;
          if (clock >= 1) {
            clock -= 1;
            heldValue = Math.round(x * steps) / steps;
          }
          x = heldValue;
        }
        low += split * (x - low);
        x = tone < 0 ? x + tone * (x - low) : x + tone * 1.5 * (x - low);
        if (cutting >= 0) {
          x *= cutting / cutFrames;
          cutting -= 1;
          if (cutting < 0) ended = true;
        }
        out[at + i] = (out[at + i] as number) + x * gain;
      }
      if (layers.every((l) => l.done())) ended = true;
    },
    gate: () => {},
    cut: () => {
      if (cutting < 0) cutting = cutFrames;
    },
    held: () => false,
    done: () => ended,
  };
}

/** Seconds the longest of these strokes rings. */
export function drumTail(
  params: PlanParams,
  events: readonly PlanEvent[],
  sounds?: PlanSounds,
): number {
  const pieces = new Set<DrumPiece>();
  let longest = 0;
  for (const e of events) {
    const piece = drumAt(e.pitch)?.id;
    if (!piece) continue;
    const sample = soundAt(sounds, piece, e.velocity);
    if (sample) longest = Math.max(longest, drumSampleSeconds(params, piece, sample));
    else pieces.add(piece);
  }
  for (const piece of pieces) {
    const { layers } = KITS[params.kit as DrumKit][piece];
    const decay = Math.max(1, params[drumParam(piece, 'Decay')] as number);
    for (const l of layers)
      longest = Math.max(
        longest,
        l.decay * decay +
          (l.attack ?? 0) +
          (l.kind === 'noise' ? (l.repeats ?? 0) * REPEAT_SECONDS : 0),
      );
  }
  return longest + 0.02;
}
