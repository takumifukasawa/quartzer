import { createEnvelope } from '../dsp/envelope.ts';
import { createFilter, type FilterType } from '../dsp/filter.ts';
import { dbToGain, decayFactor, midiToHz } from '../dsp/math.ts';
import { createNoise, type Wave, waveSample } from '../dsp/oscillator.ts';
import type { Read } from './effects.ts';
import type { PlanEvent, PlanParams } from './plan.ts';

export type Voice = {
  key: string;
  /** a new voice cuts the sounding ones of the same group */
  choke?: string;
  /** `render` gets a `right`, and `out` is the left side */
  stereo?: boolean;
  /** adds `n` samples to `out` from `at` */
  render: (
    out: Float32Array,
    at: number,
    n: number,
    params: PlanParams,
    read: Read,
    right?: Float32Array,
  ) => void;
  /** note off after `frames` more samples */
  gate: (frames: number) => void;
  /** a quick fade, for a note that was deleted or is started again */
  cut: () => void;
  held: () => boolean;
  done: () => boolean;
};

/** Headroom: two notes at full velocity and 0 dB stay below full scale. */
const VOICE_GAIN = 0.5;

export function createVoice(
  sampleRate: number,
  event: PlanEvent,
  gateFrames: number,
  start: PlanParams,
): Voice {
  const num = (id: string) => start[id] as number;
  const env = createEnvelope(sampleRate, num('attack'), num('decay'), num('sustain'));
  const filter = createFilter(sampleRate);
  const noise = createNoise(event.noiseSeed);
  const velocity = (event.velocity / 127) ** 2;
  let left = gateFrames;
  let held = true;
  let phase = 0;
  let pitchEnv = 1;
  let filterEnv = 1;
  let lastInc = -1;
  let lastGain = -1;

  const release = (seconds: number) => {
    held = false;
    env.release(seconds);
  };

  return {
    key: event.key,
    render: (out, at, n, params, read) => {
      // pitch and filter move once per call (at most 32 samples)
      const value = (id: string) => params[id] as number;
      const blocks = sampleRate / n;
      const pitch =
        event.pitch + value('transpose') + value('detune') / 100 + value('pitchAmount') * pitchEnv;
      const inc = Math.min(0.45, midiToHz(pitch) / sampleRate);
      const fromInc = lastInc < 0 ? inc : lastInc;
      const incStep = (inc - fromInc) / n;
      const hz = read('cutoff') * 2 ** (value('filterAmount') * filterEnv);
      filter.set(params.filterType as FilterType, hz, value('resonance'));
      const wave = params.wave as Wave;
      const mix = value('noise');
      const gain = dbToGain(value('level')) * velocity * VOICE_GAIN;
      const fromGain = lastGain < 0 ? gain : lastGain;
      const gainStep = (gain - fromGain) / n;
      for (let i = 0; i < n; i++) {
        if (held && left-- <= 0) release(value('release'));
        const step = fromInc + incStep * i;
        const tone = mix < 1 ? waveSample(wave, phase, step) * (1 - mix) : 0;
        const hiss = mix > 0 ? noise() * mix : 0;
        phase += step;
        if (phase >= 1) phase -= 1;
        const index = at + i;
        out[index] =
          (out[index] as number) +
          filter.next(tone + hiss) * env.next() * (fromGain + gainStep * i);
      }
      lastInc = inc;
      lastGain = gain;
      pitchEnv *= decayFactor(value('pitchTime'), blocks);
      filterEnv *= decayFactor(value('filterTime'), blocks);
    },
    gate: (frames) => {
      if (held) left = Math.min(left, frames);
    },
    cut: () => release(0.005),
    // a note whose time is up ends by its own release, also when the same one starts again now
    held: () => held && left > 0,
    done: () => env.done(),
  };
}

/** seconds from note off to silence */
export const synthTail = (params: PlanParams): number => (params.release as number) + 0.01;
