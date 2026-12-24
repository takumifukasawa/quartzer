import { describe, expect, it } from 'vitest';
import { analyze } from '../src/engine/analyze.ts';
import { compile } from '../src/engine/compile.ts';
import { curveValue } from '../src/engine/core/curve.ts';
import { createEngine } from '../src/engine/core/engine.ts';
import { render } from '../src/engine/render.ts';
import { encodeWav } from '../src/engine/wav.ts';
import { DEVICES, type ParamTable } from '../src/project/params.ts';
import type { Project } from '../src/project/schema.ts';
import { edit, project, song } from './helpers.ts';

const SR = 48000;
const beep = (duration = 0.2) =>
  edit(project('one-shot'), {
    op: 'note.add',
    clipId: 'sfx-1',
    id: 'n',
    pitch: 69,
    start: 0,
    duration,
    velocity: 127,
  });
const loop = (p: Project, more = {}) =>
  render({ plan: compile(p), sampleRate: SR, start: 0, end: 16, mode: 'loop', ...more });

/** runs an engine for some seconds in blocks of 128, as the audio thread does */
function run(engine: ReturnType<typeof createEngine>, seconds: number) {
  const n = Math.ceil((seconds * SR) / 128) * 128;
  const l = new Float32Array(n);
  const r = new Float32Array(n);
  for (let i = 0; i < n; i += 128) engine.process(l, r, i, 128);
  return { l, r };
}
const maxStep = (x: Float32Array) => {
  let m = 0;
  for (let i = 1; i < x.length; i++) m = Math.max(m, Math.abs(x[i]! - x[i - 1]!));
  return m;
};

describe('render', () => {
  it('8 bars at 120 BPM are exactly 768,000 samples, finite and audible', () => {
    const [mix] = loop(song());
    expect(mix!.left).toHaveLength(768000);
    expect(mix!.right).toHaveLength(768000);
    expect(analyze(mix!.left, mix!.right, SR)).toMatchObject({ nonFinite: 0, silent: false });
  });

  it('stems share the length and add up to the mix', () => {
    const p = song();
    const [mix] = loop(p);
    const stems = loop(p, { stems: true });
    expect(stems.map((s) => s.trackId)).toEqual(['lead', 'bass', 'drums']);
    let worst = 0;
    for (let i = 0; i < 768000; i++)
      worst = Math.max(worst, Math.abs(mix!.left[i]! - stems.reduce((s, f) => s + f.left[i]!, 0)));
    expect(worst).toBeLessThan(1e-5);
  });

  it('a loop begins with the echoes of its end', () => {
    const p = edit(
      project('loop'),
      { op: 'device.add', trackId: 'lead', type: 'delay', params: { feedback: 0.6, mix: 0.5 } },
      {
        op: 'note.add',
        clipId: 'lead-1',
        pitch: 60,
        start: 3840 * 2 - 480,
        duration: 480,
        velocity: 120,
      },
    );
    const plan = compile(p);
    const at = (mode: 'loop' | 'one-shot') =>
      render({ plan, sampleRate: SR, start: 0, end: 4, mode })[0]!.left.slice(0, 24000);
    const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak(at('one-shot'))).toBe(0);
    expect(peak(at('loop'))).toBeGreaterThan(0.01);
    const [whole] = render({ plan, sampleRate: SR, start: 0, end: 4, mode: 'loop' });
    expect(analyze(whole!.left, whole!.right, SR).seam).toBeLessThan(0.1);
  });

  it('a one-shot includes its tail and ends in silence', () => {
    const p = beep();
    const plan = compile(p);
    const [f] = render({ plan, sampleRate: SR, start: 0, end: 0.2, mode: 'one-shot', trim: true });
    expect(f!.left.length).toBeGreaterThan(0.3 * SR);
    expect(Math.abs(f!.left.at(-1)!)).toBeLessThan(1e-6);
  });

  it('gives the same samples every time, noise included', () => {
    const p = edit(beep(), { op: 'device.update', deviceId: 'sfx-synth', params: { noise: 0.7 } });
    const once = () =>
      render({ plan: compile(p), sampleRate: SR, start: 0, end: 0.5, mode: 'one-shot' })[0]!.left;
    expect(once()).toEqual(once());
  });

  it('plays the pitch of the note', () => {
    const p = edit(beep(0.5), {
      op: 'device.update',
      deviceId: 'sfx-synth',
      params: { wave: 'sine' },
    });
    const [f] = render({ plan: compile(p), sampleRate: SR, start: 0, end: 0.5, mode: 'one-shot' });
    let crossings = 0;
    for (let i = 4800; i < 4800 + 19200; i++)
      if (f!.left[i - 1]! < 0 && f!.left[i]! >= 0) crossings++;
    expect(crossings / 0.4).toBeCloseTo(440, -1);
  });

  it('refuses empty and endless ranges', () => {
    const plan = compile(beep());
    expect(() => render({ plan, sampleRate: SR, start: 1, end: 1, mode: 'loop' })).toThrow(/empty/);
    expect(() => render({ plan, sampleRate: SR, start: 0, end: 9e9, mode: 'loop' })).toThrow(
      /longer/,
    );
  });

  it('stays finite at the ends of every parameter range', () => {
    for (const end of ['min', 'max'] as const) {
      let p = beep();
      for (const type of ['filter', 'drive', 'delay', 'reverb'] as const)
        p = edit(p, { op: 'device.add', trackId: 'sfx', type });
      const plan = structuredClone(compile(p));
      for (const [i, d] of [plan.tracks[0]!.instrument!, ...plan.tracks[0]!.effects].entries()) {
        const defs = DEVICES[p.devices[i]!.type].params as ParamTable;
        d.params = Object.fromEntries(
          Object.entries(defs).map(([id, def]) => [
            id,
            def.kind === 'number' ? def[end] : def.default,
          ]),
        );
      }
      const [f] = render({ plan, sampleRate: SR, start: 0, end: 0.5, mode: 'one-shot' });
      expect(analyze(f!.left, f!.right, SR).nonFinite).toBe(0);
    }
  });
});

describe('playback', () => {
  it('starts each note once per loop pass, whatever the edits', () => {
    const p = song();
    const e = createEngine(SR);
    e.setPlan(compile(p));
    e.play({ from: 0, loop: { start: 0, end: 2 } });
    for (let i = 0; i < 100; i++) {
      run(e, 0.02);
      // an unrelated edit while playing
      e.setPlan(compile(edit(p, { op: 'track.update', trackId: 'lead', gain: -(i % 6) })));
    }
    const passes = Math.floor((100 * Math.ceil((0.02 * SR) / 128) * 128) / SR / 2);
    const elapsed = (100 * Math.ceil((0.02 * SR) / 128) * 128) / SR - passes * 2;
    expect(e.status().started).toBe(passes * 12 + (Math.floor(elapsed / 0.5) + 1) * 3);
  });

  it('stop and play many times leaves no voices behind and does not click', () => {
    const p = edit(beep(5), {
      op: 'device.update',
      deviceId: 'sfx-synth',
      params: { wave: 'sine', attack: 0.01 },
    });
    const long = edit(p, { op: 'clip.update', clipId: 'sfx-1', duration: 5 });
    const e = createEngine(SR);
    e.setPlan(compile(long));
    let step = 0;
    for (let i = 0; i < 20; i++) {
      e.play({ from: 0 });
      step = Math.max(step, maxStep(run(e, 0.1).l));
      expect(e.status().voices).toBe(1);
      e.stop();
      step = Math.max(step, maxStep(run(e, 0.05).l));
      expect(e.status()).toMatchObject({ voices: 0, playing: false });
    }
    // a 440 Hz sine at this level moves at most ~0.02 per sample
    expect(step).toBeLessThan(0.03);
    expect(e.status().started).toBe(20);
  });

  it('a deleted note stops, a changed tempo keeps the beat', () => {
    const p = edit(beep(5), { op: 'clip.update', clipId: 'sfx-1', duration: 5 });
    const e = createEngine(SR);
    e.setPlan(compile(p));
    e.play({ from: 0 });
    run(e, 0.1);
    e.setPlan(compile(edit(p, { op: 'note.remove', clipId: 'sfx-1', noteIds: ['n'] })));
    run(e, 0.1);
    expect(e.status().voices).toBe(0);
    const before = e.status().time;
    e.setPlan(compile(edit(p, { op: 'tempo.set', bpm: 60 })));
    expect(e.status().time).toBeCloseTo(before * 2, 3);
  });

  it('solo and mute choose the tracks that sound', () => {
    const p = edit(song(), { op: 'track.update', trackId: 'bass', solo: true });
    const e = createEngine(SR);
    e.setPlan(compile(p));
    e.play({ from: 0 });
    run(e, 0.3);
    const { trackPeaks } = e.status();
    expect(trackPeaks.bass).toBeGreaterThan(0.01);
    expect(trackPeaks.lead).toBe(0);
  });
});

it('curves interpolate, hold and step', () => {
  const c = [
    { time: 0, value: 100, hold: false },
    { time: 1, value: 10000, hold: true },
    { time: 2, value: 5, hold: false },
  ];
  expect(curveValue(c, -1)).toBe(100);
  expect(curveValue(c, 0.5, true)).toBeCloseTo(1000);
  expect(curveValue(c, 1.9)).toBe(10000);
  expect(curveValue(c, 9)).toBe(5);
});

it('writes a correct WAV header and cuts off what is too loud', () => {
  const wav = encodeWav(new Float32Array([0, 2, NaN]), new Float32Array([-2, 0.5, 0]), SR);
  const v = new DataView(wav.buffer);
  const tag = (at: number) => String.fromCharCode(...wav.slice(at, at + 4));
  expect([tag(0), tag(8), tag(12), tag(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
  expect(v.getUint32(4, true)).toBe(wav.length - 8);
  expect([v.getUint16(20, true), v.getUint16(22, true), v.getUint32(24, true)]).toEqual([1, 2, SR]);
  expect([v.getUint32(28, true), v.getUint16(32, true), v.getUint16(34, true)]).toEqual([
    192000, 4, 16,
  ]);
  expect(v.getUint32(40, true)).toBe(12);
  expect(Array.from({ length: 6 }, (_, i) => v.getInt16(44 + i * 2, true))).toEqual([
    0, -32767, 32767, 16384, 0, 0,
  ]);
});
