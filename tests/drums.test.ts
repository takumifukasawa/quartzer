import { describe, expect, it } from 'vitest';
import type { Command } from '../src/commands/batch.ts';
import { analyze } from '../src/engine/analyze.ts';
import { compile } from '../src/engine/compile.ts';
import { createDrumVoice, drumTail } from '../src/engine/core/drums.ts';
import { createEngine } from '../src/engine/core/engine.ts';
import { render } from '../src/engine/render.ts';
import {
  DRUM_KITS,
  DRUM_PIECES,
  type DrumKit,
  type DrumPiece,
  drumAt,
  drumParam,
} from '../src/project/devices/drums.ts';
import { defaultParams, type ParamValue } from '../src/project/params.ts';
import { edit, project } from './helpers.ts';

const SR = 48000;
const eventAt = (pitch: number) => ({
  key: `k${pitch}`,
  clipId: '',
  start: 0,
  duration: 0.1,
  pitch,
  velocity: 127,
  noiseSeed: 22,
});
const pitchOf = (piece: DrumPiece) => DRUM_PIECES.find((p) => p.id === piece)!.pitches[0];

function stroke(kit: DrumKit, piece: DrumPiece, given: Record<string, ParamValue> = {}) {
  const params = { ...defaultParams('drums'), kit, ...given };
  const voice = createDrumVoice(SR, eventAt(pitchOf(piece)), params)!;
  const out = new Float32Array(SR * 11);
  let n = 0;
  for (; !voice.done() && n + 32 <= out.length; n += 32) voice.render(out, n, 32, params, () => 0);
  const x = out.subarray(0, n);
  let peak = 0;
  let energy = 0;
  let change = 0;
  for (let i = 1; i < n; i++) {
    peak = Math.max(peak, Math.abs(x[i]!));
    energy += x[i]! ** 2;
    change += (x[i]! - x[i - 1]!) ** 2;
  }
  // `brightness` is the frequency of a sine that would change as fast
  const brightness = (Math.asin(Math.min(1, Math.sqrt(change / energy) / 2)) * SR) / Math.PI;
  return { x, peak, seconds: n / SR, brightness, done: voice.done() };
}

const kitTrack = (...notes: [pitch: number, start: number][]) =>
  edit(
    project('loop'),
    ...notes.map(([pitch, start]): Command => ({
      op: 'note.add',
      clipId: 'drums-1',
      pitch,
      start,
      duration: 240,
      velocity: 127,
    })),
  );

describe('drum kits', () => {
  it('give each key at most one sound, on the places of General MIDI', () => {
    const pitches = DRUM_PIECES.flatMap((p) => [...p.pitches]);
    expect(new Set(pitches).size).toBe(pitches.length);
    expect([36, 38, 39, 42, 46, 49, 51].map((p) => drumAt(p)?.id)).toEqual([
      'kick',
      'snare',
      'clap',
      'closedHat',
      'openHat',
      'crash',
      'ride',
    ]);
    expect(drumAt(60)).toBeUndefined();
  });

  it.each(DRUM_KITS)('%s: every sound is heard, keeps its place in the mix and ends', (kit) => {
    const peaks = {} as Record<DrumPiece, number>;
    for (const { id } of DRUM_PIECES) {
      const s = stroke(kit, id);
      expect(s.x.every(Number.isFinite)).toBe(true);
      expect(s.done).toBe(true);
      expect(Math.abs(s.x.at(-1)!)).toBeLessThan(0.002);
      expect(s.seconds).toBeLessThanOrEqual(
        drumTail({ ...defaultParams('drums'), kit }, [eventAt(pitchOf(id))]),
      );
      peaks[id] = s.peak;
    }
    // a voice at full velocity stays at half of full scale, as in the synth
    expect(peaks.kick).toBeGreaterThan(0.4);
    expect(Math.max(...Object.values(peaks))).toBeLessThan(0.56);
    expect(Math.min(...Object.values(peaks))).toBeGreaterThan(0.1);
    for (const id of ['closedHat', 'openHat', 'ride', 'shaker'] as const)
      expect(peaks[id]).toBeLessThan(peaks.kick * 0.6);
  });

  it.each(DRUM_KITS)('%s: the sounds are told apart by pitch and length', (kit) => {
    const s = (id: DrumPiece) => stroke(kit, id);
    expect(s('kick').brightness).toBeLessThan(s('snare').brightness / 2);
    expect(s('snare').brightness).toBeLessThan(s('closedHat').brightness);
    expect(s('openHat').seconds).toBeGreaterThan(s('closedHat').seconds * 3);
    expect(s('crash').seconds).toBeGreaterThan(s('openHat').seconds);
    expect(s('lowTom').brightness).toBeLessThan(s('midTom').brightness);
    expect(s('midTom').brightness).toBeLessThan(s('highTom').brightness);
  });

  it('knobs: tune, decay, tone and level each do what they say, on their own sound only', () => {
    const plain = stroke('808', 'kick');
    const kick = (knob: 'Tune' | 'Decay' | 'Tone' | 'Level', v: number) =>
      stroke('808', 'kick', { [drumParam('kick', knob)]: v });
    expect(kick('Tune', 12).brightness).toBeGreaterThan(plain.brightness * 1.6);
    expect(kick('Decay', 2).seconds).toBeCloseTo(plain.seconds * 2, 1);
    const snare = (v: number) => stroke('808', 'snare', { [drumParam('snare', 'Tone')]: v });
    expect(snare(-1).brightness).toBeLessThan(snare(0).brightness);
    expect(snare(1).brightness).toBeGreaterThan(snare(0).brightness);
    expect(kick('Level', -6).peak).toBeCloseTo(plain.peak / 2, 1);
    expect(stroke('808', 'snare', { kickTune: 12 }).x).toEqual(stroke('808', 'snare').x);
  });

  it('stay finite and end at the ends of every knob', () => {
    for (const { id } of DRUM_PIECES)
      for (const [tune, decay, tone] of [
        [-24, 0.25, -1],
        [24, 0.25, 1],
      ] as const) {
        const s = stroke('909', id, {
          [drumParam(id, 'Tune')]: tune,
          [drumParam(id, 'Decay')]: decay,
          [drumParam(id, 'Tone')]: tone,
        });
        expect(s.done && s.x.every(Number.isFinite)).toBe(true);
        expect(s.peak).toBeLessThan(2);
      }
  });
});

describe('drums on a track', () => {
  /** level of the drum track between two times */
  const heard = (p: ReturnType<typeof project>, from: number, to: number) => {
    const [f] = render({ plan: compile(p), sampleRate: SR, start: 0, end: 4, mode: 'one-shot' });
    return f!.left.slice(from * SR, to * SR).reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  };

  it('a new loop has a kit, and a silent key makes no sound', () => {
    expect(project('loop').devices.map((d) => d.type)).toEqual(['synth', 'synth', 'drums']);
    expect(heard(kitTrack([36, 0]), 0, 0.2)).toBeGreaterThan(0.3);
    expect(heard(kitTrack([60, 0]), 0, 0.5)).toBe(0);
  });

  it('a closed hat ends an open one; other sounds ring on past their notes', () => {
    // at 120 BPM 240 ticks are 0.125 s; the closed hat is over after 0.09 s more
    const open = heard(kitTrack([46, 0]), 0.23, 0.26);
    expect(open).toBeGreaterThan(0.003);
    expect(heard(kitTrack([46, 0], [42, 240]), 0.23, 0.26)).toBeLessThan(open / 5);
    expect(heard(kitTrack([46, 0], [36, 1920]), 0.23, 0.26)).toBe(open);
    expect(heard(kitTrack([49, 0]), 0.5, 0.6)).toBeGreaterThan(0.01);
  });

  it('a loop starts with the ringing of its end, without a gap', () => {
    const p = kitTrack([36, 0], [49, 7200]);
    const [f] = render({ plan: compile(p), sampleRate: SR, start: 0, end: 4, mode: 'loop' });
    expect(analyze(f!.left, f!.right, SR)).toMatchObject({ nonFinite: 0, silent: false });
    expect(analyze(f!.left, f!.right, SR).seam).toBeLessThan(0.2);
  });

  it('another instrument may take the place while a note sounds', () => {
    const engine = createEngine(SR);
    const p = edit(project('loop'), {
      op: 'note.add',
      clipId: 'lead-1',
      pitch: 60,
      start: 0,
      duration: 3840,
      velocity: 127,
    });
    engine.setPlan(compile(p));
    engine.play({ from: 0 });
    const l = new Float32Array(9600);
    const r = new Float32Array(9600);
    engine.process(l, r, 0, 4800);
    expect(engine.status().voices).toBe(1);
    const drums = edit(
      p,
      { op: 'device.remove', deviceId: 'lead-synth' },
      { op: 'device.add', trackId: 'lead', type: 'drums' },
    );
    engine.setPlan(compile(drums));
    engine.process(l, r, 4800, 4800);
    expect(l.every(Number.isFinite)).toBe(true);
    expect(engine.status().voices).toBe(0);
  });
});
