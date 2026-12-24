import { createDrumVoice, drumTail } from './drums.ts';
import type { PlanEvent, PlanParams } from './plan.ts';
import { createVoice, synthTail, type Voice } from './synth.ts';

export type Instrument = {
  /** null for a note that makes no sound */
  voice: (
    sampleRate: number,
    event: PlanEvent,
    gateFrames: number,
    params: PlanParams,
  ) => Voice | null;
  /** seconds until silence after the last note ends */
  tail: (params: PlanParams, events: readonly PlanEvent[]) => number;
};

export const INSTRUMENTS: Record<string, Instrument> = {
  synth: { voice: createVoice, tail: synthTail },
  drums: {
    voice: (sampleRate, event, _, params) => createDrumVoice(sampleRate, event, params),
    tail: drumTail,
  },
};
