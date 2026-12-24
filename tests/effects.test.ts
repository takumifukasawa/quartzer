import { describe, expect, it, test } from 'vitest';
import { CHAIN_IDS, CHAINS } from '../src/commands/chains.ts';
import { createEngine } from '../src/engine/core/engine.ts';
import { compile } from '../src/engine/compile.ts';
import { EFFECTS } from '../src/engine/core/effects.ts';
import { delayLine } from '../src/engine/core/effects/shared.ts';
import { bandDb, band } from '../src/engine/dsp/biquad.ts';
import { render } from '../src/engine/render.ts';
import {
  defaultParams,
  DEVICE_TYPES,
  deviceDef,
  type DeviceType,
  type ParamValue,
} from '../src/project/params.ts';
import { edit, project } from './helpers.ts';

const SR = 48000;
const TYPES = DEVICE_TYPES.filter((t) => deviceDef(t).role === 'effect');
type Params = Record<string, ParamValue>;
type Source = (i: number) => number;
const tone =
  (hz: number, level = 0.5): Source =>
  (i) =>
    level * Math.sin((2 * Math.PI * hz * i) / SR);
const noise = () => {
  let s = 1;
  return () => ((s = (s * 48271) % 2147483647) / 2147483647 - 0.5) * 0.8;
};
/** `input` through one effect, in the blocks of the engine */
function through(
  type: DeviceType,
  given: Params,
  input: Source,
  seconds = 1,
  right: Source = input,
) {
  const params = { ...defaultParams(type), ...given };
  const effect = EFFECTS[type]!.create(SR, () => params);
  const l = Float32Array.from({ length: seconds * SR }, (_, i) => input(i));
  const r = Float32Array.from({ length: seconds * SR }, (_, i) => right(i));
  for (let at = 0; at < l.length; at += 32)
    effect.process(
      l,
      r,
      at,
      Math.min(32, l.length - at),
      (id) => params[id] as number,
      (hz) => hz,
    );
  return { l, r };
}
/** level of one frequency from `from` seconds on */
function level(x: Float32Array, hz: number, from = 0.3): number {
  let re = 0;
  let im = 0;
  const start = Math.round(from * SR);
  for (let i = start; i < x.length; i++) {
    re += x[i]! * Math.cos((2 * Math.PI * hz * i) / SR);
    im += x[i]! * Math.sin((2 * Math.PI * hz * i) / SR);
  }
  return (2 * Math.hypot(re, im)) / (x.length - start);
}
const peak = (x: Float32Array, from = 0, to = 1e9) =>
  x
    .subarray(Math.round(from * SR), Math.min(x.length, Math.round(to * SR)))
    .reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const db = (x: number) => 20 * Math.log10(x);

it('a delay line can be read at any place', () => {
  const line = delayLine(0.001, SR);
  for (let i = 0; i < 200; i++) {
    line.push(1);
    if (i > 60)
      for (let back = 0; back < 45; back++)
        for (const e of [-1e-15, 0, 1e-15, 1e-13]) expect(line.tap(back + e)).toBeCloseTo(1, 9);
  }
});

describe('every effect', () => {
  test.each(TYPES)('%s has a sound engine, keeps silence silent and changes a sound', (type) => {
    expect(EFFECTS[type]).toBeDefined();
    expect(peak(through(type, {}, () => 0, 0.2).l)).toBe(0);
    // an equaliser and a level at rest change nothing, by design
    const given: Params =
      type === 'eq'
        ? { midGain: 6 }
        : type === 'utility'
          ? { gain: -6 }
          : type === 'gate'
            ? { threshold: 0 }
            : type === 'limiter'
              ? { gain: 6 }
              : {};
    const { l } = through(type, given, noise(), 0.3);
    const dry = noise();
    expect(Math.max(...l.map((v) => Math.abs(v - Math.fround(dry()))))).toBeGreaterThan(0.01);
  });

  test.each(TYPES)('%s stays finite and bounded at the ends of its ranges', (type) => {
    const { params } = deviceDef(type);
    const choices = Object.entries(params).find(([, p]) => p.kind === 'enum');
    const options = choices?.[1].kind === 'enum' ? choices[1].options : [''];
    for (const option of options)
      for (const end of ['min', 'max'] as const) {
        const given: Params = Object.fromEntries(
          Object.entries(params).map(([id, p]) => [id, p.kind === 'number' ? p[end] : p.default]),
        );
        if (choices) given[choices[0]] = option;
        const { l, r } = through(type, given, noise(), 0.5);
        for (const x of [l, r]) {
          expect(x.every(Number.isFinite)).toBe(true);
          expect(peak(x)).toBeLessThan(300);
        }
      }
  });

  test.each(TYPES)('%s is quiet once its tail has passed', (type) => {
    const params = defaultParams(type);
    const tail = EFFECTS[type]!.tail(params as Record<string, number | string>);
    const hiss = noise();
    const { l, r } = through(type, {}, (i) => (i < SR / 5 ? hiss() : 0), Math.ceil(tail + 0.4));
    expect(Math.max(peak(l, 0.21 + tail), peak(r, 0.21 + tail))).toBeLessThan(0.004);
  });

  test.each(TYPES)('%s repeats exactly in a loop, so that an export has no seam', (type) => {
    // a loop that no default rate divides
    let p = edit(
      project('one-shot'),
      { op: 'clip.update', clipId: 'sfx-1', duration: 1.37 },
      {
        op: 'note.add',
        clipId: 'sfx-1',
        id: 'n',
        pitch: 57,
        start: 0,
        duration: 1.2,
        velocity: 110,
      },
      { op: 'device.add', id: 'fx', trackId: 'sfx', type },
    );
    if (type === 'reverb' || type === 'resonator')
      p = edit(p, { op: 'device.update', deviceId: 'fx', params: { decay: 0.6 } });
    const engine = createEngine(SR);
    engine.setPlan(compile(p));
    engine.play({ from: 0, loop: { start: 0, end: 1.37 } });
    const frames = Math.round(1.37 * SR);
    const pass = () => {
      const l = new Float32Array(frames);
      engine.process(l, new Float32Array(frames), 0, frames);
      return l;
    };
    pass();
    pass();
    const a = pass();
    const b = pass();
    let worst = 0;
    for (let i = 0; i < frames; i++) worst = Math.max(worst, Math.abs(a[i]! - b[i]!));
    expect(peak(a)).toBeGreaterThan(0.01);
    expect(worst).toBeLessThan(0.004);
  });
});

describe('what each effect is for', () => {
  it('the EQ has the levels of its drawn curve', () => {
    const given = { lowGain: 9, midGain: -12, midFreq: 1000, highGain: 6 };
    for (const hz of [60, 1000, 12000]) {
      const bands = [
        band('lowshelf', 150, Math.SQRT1_2, 9, SR),
        band('peak', 1000, 1, -12, SR),
        band('highshelf', 6000, Math.SQRT1_2, 6, SR),
      ];
      const drawn = bands.reduce((s, k) => s + bandDb(k, hz, SR), 0);
      expect(db(level(through('eq', given, tone(hz)).l, hz) / 0.5)).toBeCloseTo(drawn, 0);
    }
    expect(bandDb(band('lowshelf', 150, Math.SQRT1_2, 9, SR), 5, SR)).toBeCloseTo(9, 1);
    expect(bandDb(band('highshelf', 6000, Math.SQRT1_2, 6, SR), 23000, SR)).toBeCloseTo(6, 1);
  });
  it('a compressor turns down by its ratio, a limiter never passes its ceiling', () => {
    const { l } = through(
      'compressor',
      { threshold: -26, ratio: 4, makeup: 0, attack: 0.0001, release: 2 },
      tone(1000),
    );
    // 20 dB over the threshold leave as 5
    expect(db(peak(l, 0.5))).toBeCloseTo(-21, 0);
    const loud = through('limiter', { gain: 24, ceiling: -6 }, noise());
    expect(db(peak(loud.l))).toBeLessThan(-5.99);
    expect(db(peak(loud.l))).toBeGreaterThan(-6.1);
  });
  it('a gate closes under its threshold, a transient shaper lifts only the hit', () => {
    const hit: Source = (i) => (i < SR / 2 ? 0.5 : 0.005) * Math.sin(i * 0.3);
    const gated = through('gate', { threshold: -30 }, hit).l;
    expect(peak(gated, 0.2, 0.5)).toBeGreaterThan(0.49);
    expect(peak(gated, 0.8)).toBeLessThan(0.0001);
    const shaped = through('transient', { attack: 12, sustain: 0 }, tone(500)).l;
    expect(peak(shaped, 0, 0.01)).toBeGreaterThan(1);
    expect(peak(shaped, 0.4)).toBeLessThan(0.6);
  });
  it('shifters move the frequency up and down', () => {
    for (const [type, given, to] of [
      ['freqshift', { shift: 300 }, 1300],
      ['freqshift', { shift: -300 }, 700],
      ['pitchshift', { pitch: 12 }, 2000],
      ['pitchshift', { pitch: -12 }, 500],
    ] as const) {
      const { l } = through(type, given, tone(1000));
      // the jumps between grains spread a shifted pitch a little
      const around = [-20, -10, 0, 10, 20].map((d) => level(l, to + d));
      expect(Math.max(...around)).toBeGreaterThan(0.25);
      expect(level(l, 1000)).toBeLessThan(0.02);
    }
    const ring = through('ringmod', { frequency: 200 }, tone(1000)).l;
    expect(level(ring, 800)).toBeCloseTo(0.25, 2);
    expect(level(ring, 1200)).toBeCloseTo(0.25, 2);
  });
  it('a string rings at its note', () => {
    const { l } = through('resonator', { chord: 'octaves', note: 69, mix: 1, decay: 3 }, (i) =>
      i < 200 ? 0.8 : 0,
    );
    expect(level(l, 440)).toBeGreaterThan(level(l, 415) * 5);
    expect(level(l, 440)).toBeGreaterThan(level(l, 466) * 5);
  });
  it('echoes go left, right, left', () => {
    const click: Source = (i) => (i === 0 ? 1 : 0);
    const { l, r } = through('pingpong', { time: 0.1, mix: 1, tone: 20000 }, click, 1);
    const at = (x: Float32Array, s: number) => peak(x, s - 0.005, s + 0.005);
    expect(at(l, 0.1)).toBeGreaterThan(0.9);
    expect(at(r, 0.1)).toBe(0);
    expect(at(r, 0.2)).toBeGreaterThan(0.3);
    expect(at(l, 0.2)).toBe(0);
  });
  it('a widened mono sound is unchanged in mono', () => {
    const hiss = Float32Array.from({ length: SR / 2 }, noise());
    const { l, r } = through('widener', { amount: 1 }, (i) => hiss[i]!, 0.5);
    let side = 0;
    let wrong = 0;
    for (let i = 0; i < l.length; i++) {
      wrong = Math.max(wrong, Math.abs((l[i]! + r[i]!) / 2 - hiss[i]!));
      side = Math.max(side, Math.abs(l[i]! - r[i]!));
    }
    expect(wrong).toBeLessThan(1e-6);
    expect(side).toBeGreaterThan(0.2);
  });
});

test.each(CHAIN_IDS)('chain %s: one command, audible, not much too loud', (chain) => {
  const p = edit(
    project('one-shot'),
    { op: 'note.add', clipId: 'sfx-1', pitch: 60, start: 0, duration: 0.3, velocity: 110 },
    { op: 'device.addChain', trackId: 'sfx', chain },
  );
  expect(p.devices.slice(1).map((d) => d.type)).toEqual(CHAINS[chain].devices.map((d) => d.type));
  const [f] = render({ plan: compile(p), sampleRate: SR, start: 0, end: 0.5, mode: 'one-shot' });
  expect(f!.left.every(Number.isFinite)).toBe(true);
  expect(peak(f!.left)).toBeGreaterThan(0.02);
  expect(peak(f!.left)).toBeLessThan(1);
});

test('a sharp, low filter is written to the end of its ringing', () => {
  for (const type of ['filter', 'autofilter'] as const) {
    const params = { ...defaultParams(type), cutoff: 60, resonance: 20 };
    const tail = EFFECTS[type]!.tail(params);
    const { l } = through(
      type,
      { cutoff: 60, resonance: 20 },
      (i) => (i === 0 ? 1 : 0),
      Math.ceil(tail) + 1,
    );
    expect(peak(l, tail)).toBeLessThan(peak(l, 0) * 0.001);
  }
});
