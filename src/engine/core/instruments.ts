import { createDrumVoice, drumTail } from './drums.ts';
import { soundAt } from './layers.ts';
import type { PlanEvent, PlanParams, PlanSounds } from './plan.ts';
import { createSampleVoice, samplerTail } from './sampler.ts';
import { createVoice, synthTail, type Voice } from './synth.ts';

export type Instrument = {
  /** null for a note that makes no sound */
  voice: (
    sampleRate: number,
    event: PlanEvent,
    gateFrames: number,
    params: PlanParams,
    sounds?: PlanSounds,
    /** frames of the note that have passed already */
    skip?: number,
  ) => Voice | null;
  /** seconds until silence after the last note ends */
  tail: (params: PlanParams, events: readonly PlanEvent[], sounds?: PlanSounds) => number;
  /** a note that began before the start position is heard from there on */
  chase?: boolean;
};

export const INSTRUMENTS: Record<string, Instrument> = {
  synth: { voice: createVoice, tail: synthTail },
  drums: {
    voice: (sampleRate, event, _, params, sounds) =>
      createDrumVoice(sampleRate, event, params, sounds),
    tail: drumTail,
  },
  sampler: {
    voice: (sampleRate, event, gate, params, sounds, skip) =>
      createSampleVoice(
        sampleRate,
        event,
        gate,
        params,
        soundAt(sounds, 'main', event.velocity),
        skip,
      ),
    tail: (params, events, sounds) => samplerTail(params, events, sounds),
    chase: true,
  },
};
