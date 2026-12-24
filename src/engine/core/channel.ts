import { dbToGain } from '../dsp/math.ts';
import { curveValue } from './curve.ts';
import { type Effect, EFFECTS, type Read } from './effects.ts';
import type { Curves, PlanDevice, PlanEvent, PlanParams, PlanTrack } from './plan.ts';
import { createVoice, type Voice } from './synth.ts';

/** the longest stretch rendered with one set of parameter values */
export const BLOCK = 32;
const SMOOTH = 0.13;

export type Channel = {
  update: (track: PlanTrack) => void;
  start: (event: PlanEvent, gateFrames: number) => void;
  /** renders the track and adds it to the output; `time` is the song time in seconds */
  mixInto: (
    l: Float32Array,
    r: Float32Array,
    at: number,
    n: number,
    time: number,
    audible: boolean,
  ) => void;
  /** every held note ends within `frames` (the loop end, a stop) */
  gateAll: (frames: number) => void;
  voices: () => number;
  /** the highest level since the last call */
  takePeak: () => number;
};

const isHz = (param: string) => param === 'cutoff';

/** One track: voices, effects, then volume, pan and mute. */
export function createChannel(sampleRate: number, first: PlanTrack): Channel {
  let track = first;
  let voices: Voice[] = [];
  let peak = 0;
  let gainL = NaN;
  let gainR = NaN;
  let time = 0;
  const effects = new Map<string, Effect>();
  const mono = new Float32Array(BLOCK);
  const left = new Float32Array(BLOCK);
  const right = new Float32Array(BLOCK);

  const reader =
    (params: PlanParams, curves: Curves): Read =>
    (id) => {
      const curve = curves[id];
      return curve ? curveValue(curve, time, isHz(id)) : (params[id] as number);
    };
  const deviceReader = (d: PlanDevice) => reader(d.params, d.curves);
  let readInstrument: Read | null = null;
  let chain: { id: string; read: Read; effect: Effect }[] = [];

  const update = (next: PlanTrack) => {
    track = next;
    readInstrument = next.instrument && deviceReader(next.instrument);
    const ids = new Set(next.effects.map((d) => d.id));
    for (const id of effects.keys()) if (!ids.has(id)) effects.delete(id);
    chain = next.effects.flatMap((d) => {
      if (!d.enabled) {
        // forget its echoes: they would come back when it is switched on again
        effects.delete(d.id);
        return [];
      }
      let effect = effects.get(d.id);
      if (!effect) {
        const { id } = d;
        const params = () => track.effects.find((x) => x.id === id)?.params ?? d.params;
        effect = EFFECTS[d.type]?.create(sampleRate, params);
        if (!effect) return [];
        effects.set(id, effect);
      }
      return [{ id: d.id, read: deviceReader(d), effect }];
    });
    const keys = new Set(next.events.map((e) => e.key));
    for (const v of voices)
      if (v.held() && !v.key.startsWith('preview/') && !keys.has(v.key)) v.cut();
  };
  update(first);

  return {
    update,
    start: (event, gateFrames) => {
      const { instrument } = track;
      if (!instrument?.enabled) return;
      // the same note again while it is held (it was dragged later): never two at once
      for (const v of voices) if (v.key === event.key && v.held()) v.cut();
      voices.push(createVoice(sampleRate, event, gateFrames, instrument.params));
    },
    mixInto: (l, r, at, n, now, audible) => {
      time = now;
      mono.fill(0);
      const { instrument } = track;
      if (instrument && readInstrument) {
        for (const v of voices) v.render(mono, 0, n, instrument.params, readInstrument);
        if (voices.some((v) => v.done())) voices = voices.filter((v) => !v.done());
      } else voices = [];
      left.set(mono);
      right.set(mono);
      for (const { effect, read } of chain) effect.process(left, right, 0, n, read);

      const { curves } = track;
      const db = curves.gain ? curveValue(curves.gain, now) : track.gain;
      const pan = curves.pan ? curveValue(curves.pan, now) : track.pan;
      const gain = audible ? dbToGain(db) : 0;
      // equal power, 0 dB in the centre
      const angle = ((pan + 1) * Math.PI) / 4;
      const toL = gain * Math.cos(angle) * Math.SQRT2;
      const toR = gain * Math.sin(angle) * Math.SQRT2;
      const fromL = Number.isNaN(gainL) ? toL : gainL;
      const fromR = Number.isNaN(gainR) ? toR : gainR;
      gainL = fromL + (toL - fromL) * SMOOTH;
      gainR = fromR + (toR - fromR) * SMOOTH;
      const stepL = (gainL - fromL) / n;
      const stepR = (gainR - fromR) / n;
      for (let i = 0; i < n; i++) {
        const a = (left[i] as number) * (fromL + stepL * i);
        const b = (right[i] as number) * (fromR + stepR * i);
        peak = Math.max(peak, Math.abs(a), Math.abs(b));
        l[at + i] = (l[at + i] as number) + a;
        r[at + i] = (r[at + i] as number) + b;
      }
    },
    gateAll: (frames) => {
      for (const v of voices) v.gate(frames);
    },
    voices: () => voices.length,
    takePeak: () => {
      const p = peak;
      peak = 0;
      return p;
    },
  };
}
