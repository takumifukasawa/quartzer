import { createEnvelope } from '../dsp/envelope.ts';
import { dbToGain } from '../dsp/math.ts';
import { KERNEL, KERNEL_HALF, KERNEL_STEPS } from '../dsp/kernel.ts';
import { soundAt } from './layers.ts';
import type { PlanEvent, PlanParams, PlanSample, PlanSounds } from './plan.ts';
import type { Voice } from './synth.ts';

const CUT_SECONDS = 0.005;
/** a cut in the middle of the file fades this long */
const EDGE_SECONDS = 0.003;
const SHORTEST_ATTACK = 0.001;
/** above this many samples per step the filter against aliasing gets no wider */
const WIDEST = 4;

const num = (p: PlanParams, id: string) => p[id] as number;

/** The part that is played, in frames of the file, in the direction it is played. */
function partOf(p: PlanParams, { frames }: PlanSample) {
  const loop = p.mode === 'loop';
  const reverse = p.direction === 'reverse';
  const from = Math.floor(num(p, 'start') * frames);
  const to = Math.ceil(num(p, 'end') * frames);
  const loopFrom = Math.max(from, Math.floor(num(p, 'loopStart') * frames));
  // backwards there is nothing before the loop: it begins at the end
  const first = loop && reverse ? loopFrom : from;
  const length = to - first;
  const back = loop && !reverse ? loopFrom - from : 0;
  return { first, to, length, reverse, loop: loop && back < length ? { back } : null };
}

const speed = (p: PlanParams, s: PlanSample, pitch: number, tune: number) =>
  s.rate * 2 ** ((pitch - num(p, 'root') + tune) / 12);

/** A recorded sound, read at another speed for another pitch. Null when it has nothing to play. */
export function createSampleVoice(
  sampleRate: number,
  event: PlanEvent,
  gateFrames: number,
  start: PlanParams,
  sample: PlanSample | undefined,
  skip = 0,
): Voice | null {
  if (!sample) return null;
  const { data, channels, frames } = sample;
  const { first, to, length, reverse, loop } = partOf(start, sample);
  if (length <= 0) return null;
  const span = loop ? length - loop.back : length;
  /** the end of each round blends into what comes before the loop, as far as the file has that */
  const before = loop ? (reverse ? frames - to : first + loop.back) : 0;
  const fade = loop ? Math.min(num(start, 'loopFade') * sample.rate, before, span) : 0;
  const oneShot = start.mode === 'one-shot';
  let position = (skip * speed(start, sample, event.pitch, num(start, 'tune'))) / sampleRate;
  let wrapped = false;
  const wrap = () => {
    if (!loop || position < length) return;
    position = loop.back + ((position - loop.back) % span);
    wrapped = true;
  };
  wrap();
  if (position >= length || (!oneShot && gateFrames <= 0)) return null;

  const attack = num(start, 'attack');
  // the attack of a drum is its first sample: a file played from there is not faded in
  const whole = attack <= SHORTEST_ATTACK && (reverse ? to === frames : first === 0);
  const env = createEnvelope(sampleRate, attack, num(start, 'decay'), num(start, 'sustain'), whole);
  const settled = Math.ceil((attack + num(start, 'decay') * 2) * sampleRate);
  for (let i = Math.min(skip, settled); i > 0; i--) env.next();
  const edge = Math.max(1, Math.round(EDGE_SECONDS * sampleRate));
  const cutAtEnd = !loop && (reverse ? first > 0 : to < frames);
  const velocity = (event.velocity / 127) ** 2;
  let fadeIn = skip > 0 ? 0 : 1;
  let left = gateFrames;
  let held = true;
  let ended = false;
  let lastStep = -1;
  let lastGain = -1;

  const release = (seconds: number) => {
    held = false;
    env.release(seconds);
  };
  /** index in `data` of a frame of the part, or -1 */
  const indexOf = (frame: number): number => {
    let f = frame;
    // with a fade the two sides meet in the mix, and each runs on through the file
    if (loop && !fade) {
      if (f >= length) f = loop.back + ((f - loop.back) % span);
      else if (wrapped && f < loop.back)
        f = length - 1 - ((((loop.back - 1 - f) % span) + span) % span);
    }
    const at = reverse ? to - 1 - f : first + f;
    return at >= 0 && at < frames ? at * channels : -1;
  };
  let a = 0;
  let b = 0;
  /** the sound between two frames, without what is too high for the new rate */
  const read = (position: number, step: number) => {
    const near = Math.floor(position);
    if (near === position && step === 1) {
      const i = indexOf(near);
      a = i < 0 ? 0 : (data[i] as number);
      b = channels === 2 && i >= 0 ? (data[i + 1] as number) : a;
      return;
    }
    const wide = Math.min(WIDEST, Math.max(1, step));
    const reach = KERNEL_HALF * wide;
    const from = Math.ceil(position - reach);
    const to = Math.floor(position + reach);
    // nearly always all frames lie side by side in the file, and need no look at the loop
    const start = indexOf(from);
    const next = reverse ? -channels : channels;
    const together =
      start >= 0 &&
      indexOf(to) === start + (to - from) * next &&
      !(loop && !fade && (to >= length || (wrapped && from < loop.back)));
    const scale = KERNEL_STEPS / wide;
    let sumA = 0;
    let sumB = 0;
    for (let f = from; f <= to; f++) {
      const i = together ? start + (f - from) * next : indexOf(f);
      if (i < 0) continue;
      const x = Math.abs(f - position) * scale;
      const k = x | 0;
      const y = KERNEL[k] as number;
      const w = y + ((KERNEL[k + 1] as number) - y) * (x - k);
      sumA += (data[i] as number) * w;
      if (channels === 2) sumB += (data[i + 1] as number) * w;
    }
    a = sumA / wide;
    b = sumB / wide;
    if (channels === 1) b = a;
  };

  return {
    key: event.key,
    stereo: true,
    // like a drum: the same key again takes the place of the sound that still rings
    ...(oneShot ? { choke: `key-${event.pitch}` } : {}),
    render: (l, at, n, params, value, r = l) => {
      const step = speed(params, sample, event.pitch, value('tune')) / sampleRate;
      const fromStep = lastStep < 0 ? step : lastStep;
      const gain = (dbToGain(value('level')) * velocity) / 32768;
      const fromGain = lastGain < 0 ? gain : lastGain;
      for (let i = 0; i < n && !ended; i++) {
        if (!oneShot && held && left-- <= 0) release(num(params, 'release'));
        const now = fromStep + ((step - fromStep) * i) / n;
        read(position, now);
        const over = fade > 0 ? (position - (length - fade)) / fade : 0;
        if (over > 0) {
          const [outA, outB] = [a, b];
          read(position - span, now);
          a = outA + (a - outA) * over;
          b = outB + (b - outB) * over;
        }
        let g = env.next() * (fromGain + ((gain - fromGain) * i) / n) * fadeIn;
        if (fadeIn < 1) fadeIn = Math.min(1, fadeIn + 1 / edge);
        if (cutAtEnd) g *= Math.min(1, (length - position) / now / edge);
        l[at + i] = (l[at + i] as number) + a * g;
        if (r !== l) r[at + i] = (r[at + i] as number) + b * g;
        position += now;
        wrap();
        if (position >= length || env.done()) ended = true;
      }
      lastStep = step;
      lastGain = gain;
    },
    gate: (count) => {
      if (held) left = Math.min(left, count);
    },
    cut: () => release(CUT_SECONDS),
    held: () => held && !ended && (oneShot || left > 0),
    done: () => ended,
  };
}

/** Seconds from the end of the last note to silence; a one-shot does not care when it ends. */
export function samplerTail(
  params: PlanParams,
  events: readonly PlanEvent[],
  sounds?: PlanSounds,
): number {
  if (!sounds?.main) return 0;
  if (params.mode !== 'one-shot') return num(params, 'release') + 0.01;
  let longest = 0;
  for (const e of events) {
    const sample = soundAt(sounds, 'main', e.velocity);
    if (!sample) continue;
    const { length } = partOf(params, sample);
    longest = Math.max(longest, length / speed(params, sample, e.pitch, num(params, 'tune')));
  }
  return Math.max(0, longest) + 0.01;
}
