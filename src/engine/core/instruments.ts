import { createDrumVoice, drumTail } from './drums.ts';
import type { PlanEvent, PlanParams, PlanSample } from './plan.ts';
import { createSampleVoice, samplerTail } from './sampler.ts';
import { createVoice, synthTail, type Voice } from './synth.ts';

export type Instrument = {
  /** null for a note that makes no sound */
  voice: (
    sampleRate: number,
    event: PlanEvent,
    gateFrames: number,
    params: PlanParams,
    sample?: PlanSample,
    /** frames of the note that have passed already */
    skip?: number,
  ) => Voice | null;
  /** seconds until silence after the last note ends */
  tail: (params: PlanParams, events: readonly PlanEvent[], sample?: PlanSample) => number;
  stereo?: boolean;
  /** a note that began before the start position is heard from there on */
  chase?: boolean;
};

export const INSTRUMENTS: Record<string, Instrument> = {
  synth: { voice: createVoice, tail: synthTail },
  drums: {
    voice: (sampleRate, event, _, params) => createDrumVoice(sampleRate, event, params),
    tail: drumTail,
  },
  sampler: { voice: createSampleVoice, tail: samplerTail, stereo: true, chase: true },
};
