import { type DrumPiece, drumParam } from '../../project/devices/drums.ts';
import { onePole } from '../dsp/filter.ts';
import type { PlanEvent, PlanParams, PlanSample } from './plan.ts';
import { createSampleVoice } from './sampler.ts';
import type { Voice } from './synth.ts';

/** as much headroom as the drums made by synthesis have */
const HEADROOM_DB = -6;
const SPLIT_HZ = 2500;

/** Seconds a recorded drum rings with these settings; `Decay` can only shorten it. */
export const drumSampleSeconds = (p: PlanParams, piece: DrumPiece, s: PlanSample): number =>
  (s.frames / s.rate / 2 ** ((p[drumParam(piece, 'Tune')] as number) / 12)) *
  Math.min(1, p[drumParam(piece, 'Decay')] as number);

/** A recorded sound on a pad, under the same four knobs as the synthesis it stands in for. */
export function createDrumSampleVoice(
  sampleRate: number,
  event: PlanEvent,
  params: PlanParams,
  piece: DrumPiece,
  sample: PlanSample,
): Voice | null {
  const knob = (id: 'Tune' | 'Decay' | 'Tone' | 'Level') => params[drumParam(piece, id)] as number;
  const own: PlanParams = {
    mode: 'one-shot',
    direction: 'forward',
    start: 0,
    end: 1,
    loopStart: 0,
    loopFade: 0,
    root: event.pitch,
    tune: knob('Tune'),
    level: knob('Level') + HEADROOM_DB,
    attack: 0.001,
    decay: 0.001,
    sustain: 1,
    release: 0.001,
  };
  const voice = createSampleVoice(sampleRate, event, Infinity, own, sample);
  if (!voice) return null;
  const read = (id: string) => own[id] as number;
  const tone = knob('Tone');
  const split = onePole(SPLIT_HZ, sampleRate);
  const length = drumSampleSeconds(params, piece, sample) * sampleRate;
  const fall = knob('Decay') < 1 ? 0.001 ** (1 / Math.max(1, length)) : 1;
  let level = 1;
  let lowL = 0;
  let lowR = 0;
  let left = new Float32Array(0);
  let right = left;
  return {
    ...voice,
    stereo: true,
    render: (l, at, n, _params, _read, r = l) => {
      if (left.length < n) [left, right] = [new Float32Array(n), new Float32Array(n)];
      left.fill(0);
      right.fill(0);
      voice.render(left, 0, n, own, read, right);
      const shape = (x: number, low: number) =>
        (tone < 0 ? x + tone * (x - low) : x + tone * 1.5 * (x - low)) * level;
      for (let i = 0; i < n; i++) {
        const a = left[i] as number;
        const b = right[i] as number;
        lowL += split * (a - lowL);
        lowR += split * (b - lowR);
        l[at + i] = (l[at + i] as number) + shape(a, lowL);
        if (r !== l) r[at + i] = (r[at + i] as number) + shape(b, lowR);
        level *= fall;
      }
    },
    held: () => false,
    done: () => voice.done() || level < 0.001,
  };
}
