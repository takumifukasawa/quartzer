import { expect, it } from 'vitest';
import { applyBatch, type Command } from '../src/commands/batch.ts';
import { pieceOfFile } from '../src/commands/pad-names.ts';
import { padCommands, readWav } from '../src/commands/wav-file.ts';
import { compile } from '../src/engine/compile.ts';
import { createReceiver, createSender } from '../src/engine/live/sample-link.ts';
import { render } from '../src/engine/render.ts';
import { encodeWav } from '../src/engine/wav.ts';
import type { DrumPiece } from '../src/project/devices/drums.ts';
import type { Project } from '../src/project/schema.ts';
import { parseProject, serializeProject } from '../src/project/validate.ts';
import { edit, project } from './helpers.ts';

const SR = 48000;
const sine = (hz: number, seconds: number) =>
  Float32Array.from(
    { length: seconds * SR },
    (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / SR),
  );
const put = (piece: DrumPiece, l: Float32Array, r = l): Command[] =>
  padCommands(readWav(encodeWav(l, r, SR)), piece, 'drums-kit', piece, `s-${piece}`);
const hit = (pitch: number, start = 0): Command => ({
  op: 'note.add',
  clipId: 'drums-1',
  pitch,
  start,
  duration: 120,
  velocity: 127,
});
const play = (p: Project, seconds = 0.5) =>
  render({
    plan: compile(p),
    sampleRate: SR,
    start: 0,
    end: seconds,
    mode: 'one-shot',
    trackIds: ['drums'],
  })[0]!;
const difference = (a: Float32Array, b: Float32Array, to = b.length) => {
  let most = 0;
  for (let i = 0; i < to; i++) most = Math.max(most, Math.abs(a[i]! - b[i]!));
  return most;
};
const peak = (x: Float32Array, from: number, to: number) =>
  x.slice(from, to).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const loop = project('loop');

it('a pad plays its file in stereo, 6 dB down; the others stay as they are', () => {
  const [l, r] = [sine(300, 0.3), sine(500, 0.3)];
  const p = edit(loop, ...put('kick', l, r), hit(36));
  const half = 10 ** (-6 / 20);
  const out = play(p);
  expect(
    difference(
      out.left,
      l.map((x) => x * half),
    ),
  ).toBeLessThan(0.0001);
  expect(
    difference(
      out.right,
      r.map((x) => x * half),
    ),
  ).toBeLessThan(0.0001);
  const snare = play(edit(loop, hit(38)));
  const mixed = play(edit(loop, ...put('kick', l, r), hit(38)));
  expect(difference(mixed.left, snare.left)).toBe(0);
  // taken off again it is the kit's sound, and the file is gone
  const back = edit(p, {
    op: 'device.setSample',
    deviceId: 'drums-kit',
    piece: 'kick',
    sampleId: null,
  });
  expect(back.samples).toHaveLength(0);
  expect(back.devices.at(-1)).not.toHaveProperty('pads');
  expect(difference(play(back).left, play(edit(loop, hit(36))).left)).toBe(0);
});

it('the knobs work on it, and a closed hat ends an open one', () => {
  const tone = sine(300, 0.4);
  const p = edit(loop, ...put('openHat', tone), ...put('closedHat', sine(300, 0.01)), hit(46));
  const set = (params: Record<string, number>) =>
    play(edit(p, { op: 'device.update', deviceId: 'drums-kit', params })).left;
  const plain = play(p).left;
  expect(peak(plain, 17000, 19000)).toBeGreaterThan(0.24);
  expect(peak(set({ openHatDecay: 0.5 }), 9700, 24000)).toBe(0);
  expect(difference(set({ openHatDecay: 3 }), plain, 24000)).toBe(0);
  expect(peak(set({ openHatLevel: -12 }), 0, 9000)).toBeCloseTo(0.063, 2);
  expect(peak(set({ openHatTune: 12 }), 9700, 24000)).toBeLessThan(0.001);
  expect(peak(set({ openHatTone: -1 }), 100, 9000)).toBeLessThan(peak(plain, 100, 9000));
  // 240 ticks are 6000 frames at 120 BPM
  const choked = play(edit(p, hit(42, 240))).left;
  expect(peak(choked, 7000, 19000)).toBe(0);
});

it('rings to its end in a file that is written, and is sent to the thread', () => {
  const p = edit(loop, ...put('crash', sine(300, 2)), ...put('ride', sine(400, 1)), hit(49));
  expect(play(p, 0.1).left.length).toBeGreaterThan(2 * SR);
  const [send, receive] = [createSender(), createReceiver()];
  for (const q of [p, edit(p, hit(51))])
    expect(receive(structuredClone(send(compile(q))))).toEqual(compile(q));
  expect(parseProject(serializeProject(p))).toEqual({ ok: true, value: p });
});

it('refuses what makes no sense', () => {
  const p = edit(loop, ...put('kick', sine(300, 0.1)));
  const refused = (c: Command) =>
    !applyBatch(p, { expectedRevision: p.revision, commands: [c] }).ok;
  const set = { op: 'device.setSample', sampleId: 's-kick' } as const;
  expect(refused({ ...set, deviceId: 'drums-kit' })).toBe(true);
  expect(refused({ ...set, deviceId: 'lead-synth', piece: 'kick' })).toBe(true);
  expect(refused({ ...set, deviceId: 'drums-kit', piece: 'snare', sampleId: 'no' })).toBe(true);
  expect(refused({ ...set, deviceId: 'drums-kit', piece: 'snare' })).toBe(false);
});

it('finds the pad by the name of a file', () => {
  const names: Record<string, DrumPiece | undefined> = {
    'Kick 01.wav': 'kick',
    'BD_808.wav': 'kick',
    'Snare-tight.wav': 'snare',
    'SD01.wav': 'snare',
    'HH open.wav': 'openHat',
    'OpenHat.wav': 'openHat',
    'OH_2.wav': 'openHat',
    'hihat closed.wav': 'closedHat',
    'CH1.wav': 'closedHat',
    'FloorTom.wav': 'lowTom',
    'Tom Hi.wav': 'highTom',
    'tom.wav': 'midTom',
    'Clap.wav': 'clap',
    'Rimshot.wav': 'rim',
    'Crash 16.wav': 'crash',
    'Ride bell.wav': 'ride',
    'cowbell.wav': 'cowbell',
    'Tambourine.wav': 'shaker',
    'vocal.wav': undefined,
    'chorus.wav': undefined,
  };
  for (const [name, piece] of Object.entries(names))
    expect([name, pieceOfFile(name)]).toEqual([name, piece]);
});
