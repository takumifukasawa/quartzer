import { describe, expect, it } from 'vitest';
import { applyBatch, type Command } from '../src/commands/batch.ts';
import { diffProjects } from '../src/commands/diff.ts';
import {
  importWavCommands,
  layerFileCommands,
  loadCommands,
  readWav,
  WavError,
} from '../src/commands/wav-file.ts';
import { compile } from '../src/engine/compile.ts';
import { createEngine } from '../src/engine/core/engine.ts';
import { createReceiver, createSender } from '../src/engine/live/sample-link.ts';
import { render } from '../src/engine/render.ts';
import { encodeWav } from '../src/engine/wav.ts';
import { fromBase64, toBase64 } from '../src/project/base64.ts';
import { decodeSamples, withoutSampleData } from '../src/project/samples.ts';
import type { Project } from '../src/project/schema.ts';
import { parseProject, serializeProject } from '../src/project/validate.ts';
import { edit, project } from './helpers.ts';

const SR = 48000;
const sine = (hz: number, seconds: number, rate = SR, gain = 0.5) =>
  Float32Array.from(
    { length: Math.round(seconds * rate) },
    (_, i) => gain * Math.sin((2 * Math.PI * hz * i) / rate),
  );
const wavOf = (l: Float32Array, r = l, rate = SR) => readWav(encodeWav(l, r, rate));
let n = 0;
const imported = (l: Float32Array, r = l, rate = SR, params = {}, start = 0): Project => {
  const commands = importWavCommands(wavOf(l, r, rate), 'Sound', start, () => `n${n++}`);
  const p = edit(project(), ...commands);
  return edit(p, { op: 'device.update', deviceId: p.devices[0]!.id, params });
};
const note = (p: Project, change: { pitch?: number; duration?: number }) =>
  edit(p, {
    op: 'note.update',
    clipId: p.clips[0]!.id,
    noteId: p.clips[0]!.notes[0]!.id,
    ...change,
  });
const play = (
  p: Project,
  start: number,
  end: number,
  sampleRate = SR,
  mode: 'one-shot' | 'loop' = 'one-shot',
) => render({ plan: compile(p), sampleRate, start, end, mode })[0]!;
const crossings = (x: Float32Array, from: number, to: number) => {
  let c = 0;
  for (let i = from + 1; i < to; i++) if (x[i - 1]! < 0 && x[i]! >= 0) c++;
  return c / ((to - from) / SR);
};
const difference = (a: Float32Array, b: Float32Array, from: number, to: number) => {
  let most = 0;
  for (let i = from; i < to; i++) most = Math.max(most, Math.abs(a[i]! - b[i]!));
  return most;
};

describe('WAV files', () => {
  /** a file of any format, written by hand */
  const file = (code: number, bits: number, channels: number, body: Uint8Array, extra = false) => {
    const size = extra ? 40 : 16;
    const out = new Uint8Array(12 + 8 + size + 8 + body.length);
    const v = new DataView(out.buffer);
    const text = (at: number, s: string) => out.set(new TextEncoder().encode(s), at);
    text(0, 'RIFF');
    v.setUint32(4, out.length - 8, true);
    text(8, 'WAVEfmt ');
    v.setUint32(16, size, true);
    v.setUint16(20, extra ? 0xfffe : code, true);
    v.setUint16(22, channels, true);
    v.setUint32(24, 44100, true);
    v.setUint16(32, (channels * bits) / 8, true);
    v.setUint16(34, bits, true);
    if (extra) v.setUint16(44, code, true);
    text(20 + size, 'data');
    v.setUint32(24 + size, body.length, true);
    out.set(body, 28 + size);
    return out;
  };
  const values = (bytes: Uint8Array) => {
    const w = readWav(bytes);
    return [...decodeSamples({ ...w, id: 'x', name: 'x' })];
  };

  it('reads every depth, and the extensible kind', () => {
    const half = Math.round(0.5 * 32768);
    expect(values(file(1, 8, 1, Uint8Array.of(128, 192, 64)))).toEqual([0, half, -half]);
    expect(values(file(1, 16, 1, Uint8Array.of(0, 0x40, 0, 0xc0)))).toEqual([half, -half]);
    expect(values(file(1, 24, 1, Uint8Array.of(0, 0, 0x40, 0, 0, 0xc0), true))).toEqual([
      half,
      -half,
    ]);
    expect(
      values(file(1, 32, 1, new Uint8Array(Int32Array.of(2 ** 30, -(2 ** 30)).buffer))),
    ).toEqual([half, -half]);
    expect(values(file(3, 32, 2, new Uint8Array(Float32Array.of(0.5, -0.5).buffer)))).toEqual([
      half,
      -half,
    ]);
  });

  it('turns a float file down that is too loud, and says so', () => {
    const loud = file(3, 32, 1, new Uint8Array(Float32Array.of(2, -1).buffer));
    expect(values(loud)).toEqual([32767, -16384]);
    expect(readWav(loud).warnings).toHaveLength(1);
  });

  it('says what is wrong with a file', () => {
    const wrong = (b: Uint8Array) => () => readWav(b);
    expect(wrong(new Uint8Array(3))).toThrow(/not a WAV/);
    expect(wrong(file(1, 16, 1, new Uint8Array(0)))).toThrow(/no sound/);
    expect(wrong(file(2, 4, 1, new Uint8Array(8)))).toThrow(WavError);
    expect(wrong(file(1, 8, 1, new Uint8Array(44100 * 61)))).toThrow(/61 seconds/);
    const good = file(1, 16, 1, new Uint8Array(100));
    // cut off anywhere: a reason, never another error
    for (let i = 0; i < 44; i++) expect(wrong(good.slice(0, i))).toThrow(WavError);
  });

  it('base64 of every length comes back', () => {
    for (let size = 0; size < 8; size++) {
      const bytes = Uint8Array.from({ length: size }, (_, i) => 250 - i * 31);
      expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
      expect(fromBase64(toBase64(bytes), size)).toEqual(bytes);
    }
  });
});

describe('sampler', () => {
  // to the rounding of 16 bits, once when written and once when read
  it('an imported file sounds exactly as it is, in stereo and from its first sample', () => {
    const [l, r] = [sine(440, 0.3).map((x) => x + 0.2), sine(660, 0.3)];
    const out = play(imported(l, r), 0, 0.3);
    expect(difference(out.left, l, 0, l.length)).toBeLessThan(2 / 32768);
    expect(difference(out.right, r, 0, r.length)).toBeLessThan(2 / 32768);
  });

  it('keeps pitch and level at another sample rate', () => {
    const out = play(imported(sine(5000, 0.5, 44100), undefined, 44100), 0, 0.5);
    expect(difference(out.left, sine(5000, 0.5), 200, 20000)).toBeLessThan(0.002);
  });

  it('follows the key; what would be too high for the output is left out', () => {
    const p = imported(sine(440, 1));
    expect(crossings(play(note(p, { pitch: 72 }), 0, 1).left, 100, 20000)).toBeCloseTo(880, -1);
    expect(crossings(play(note(p, { pitch: 48 }), 0, 1).left, 100, 40000)).toBeCloseTo(220, -1);
    const high = play(note(imported(sine(15000, 1)), { pitch: 72 }), 0, 1).left;
    expect(Math.max(...high.slice(2000, 20000).map(Math.abs))).toBeLessThan(0.01);
  });

  it('one-shot rings on after a short note, gate stops with it', () => {
    const level = (p: Project) => {
      const { left } = play(p, 0, 0.5);
      return Math.max(...left.slice(14400, 19200).map(Math.abs));
    };
    const p = imported(sine(440, 0.5));
    expect(level(note(p, { duration: 0.1 }))).toBeGreaterThan(0.49);
    const gate = imported(sine(440, 0.5), undefined, SR, { mode: 'gate' });
    expect(level(note(gate, { duration: 0.1 }))).toBe(0);
    // the tail of a one-shot belongs to the file that is written
    expect(play(note(p, { duration: 0.1 }), 0, 0.1).left.length).toBeGreaterThan(0.49 * SR);
  });

  it('loops the chosen part without a gap while the note is held', () => {
    // ten cycles fit the part from 0.1 s to 0.2 s
    const params = { mode: 'loop', loopStart: 0.25, end: 0.5 };
    const p = note(imported(sine(100, 0.4), undefined, SR, params), { duration: 1 });
    const long = edit(p, { op: 'clip.update', clipId: p.clips[0]!.id, duration: 1 });
    const { left } = play(long, 0, 1);
    expect(difference(left, sine(100, 1), 0, SR - 1)).toBeLessThan(0.001);
  });

  it('plays another file for softer notes, and writes each to its end', () => {
    const p = imported(sine(300, 0.1));
    const deviceId = p.devices[0]!.id;
    const long = sine(300, 0.4);
    const wav = readWav(encodeWav(long, long, SR));
    const q = edit(p, ...layerFileCommands(wav, 'Soft', deviceId, undefined, 60, 'soft'));
    const { id: noteId } = q.clips[0]!.notes[0]!;
    const at = (velocity: number) =>
      play(
        edit(q, { op: 'note.update', clipId: q.clips[0]!.id, noteId, velocity } as Command),
        0,
        0.1,
      ).left.length;
    expect(at(60) - at(61)).toBeGreaterThan(0.25 * SR);
  });

  it('fades one round of a loop into the next', () => {
    // 110.3 Hz does not fit the loop: without the fade there is a jump at each seam
    const jump = (loopFade: number, direction: string) => {
      const params = { mode: 'loop', loopStart: 0.4, end: 0.8, loopFade, direction };
      const p = note(imported(sine(110.3, 0.5), undefined, SR, params), { duration: 1 });
      const { left } = play(
        edit(p, { op: 'clip.update', clipId: p.clips[0]!.id, duration: 1 }),
        0,
        1,
      );
      let most = 0;
      for (let i = 1000; i < 47000; i++) most = Math.max(most, Math.abs(left[i]! - left[i - 1]!));
      return most;
    };
    const steepest = 0.5 * 2 * Math.PI * (110.3 / SR);
    for (const direction of ['forward', 'reverse']) {
      expect(jump(0, direction)).toBeGreaterThan(steepest * 5);
      expect(jump(0.03, direction)).toBeLessThan(steepest * 1.5);
    }
  });

  it('plays a part, backwards too', () => {
    const ramp = Float32Array.from({ length: 9600 }, (_, i) => i / 9600);
    const part = play(imported(ramp, ramp, SR, { start: 0.25, end: 0.75 }), 0, 0.2).left;
    expect(part[2000]).toBeCloseTo((2400 + 2000) / 9600, 3);
    expect(Math.max(...part.slice(4801).map(Math.abs))).toBe(0);
    const back = play(imported(ramp, ramp, SR, { direction: 'reverse' }), 0, 0.2).left;
    expect(back[0]).toBeCloseTo(9599 / 9600, 3);
    expect(back[9000]).toBeCloseTo(599 / 9600, 3);
    // nothing between Start and End is silence, not an error
    const none = imported(ramp, ramp, SR, { start: 0.8, end: 0.2, mode: 'loop' });
    expect(Math.max(...play(none, 0, 0.2).left)).toBe(0);
  });

  it('is heard from the middle when playback starts there', () => {
    const l = sine(440, 1);
    const p = imported(l);
    const { left } = play(p, 0.5, 1);
    expect(difference(left, l.slice(24000), 200, 20000)).toBeLessThan(0.001);
    // also after a count-in, not before it
    const engine = createEngine(SR);
    engine.setPlan(compile(p));
    engine.play({ from: 0.5, end: 1, countIn: 1 });
    const out = new Float32Array(SR);
    engine.process(out, new Float32Array(SR), 0, SR);
    expect(Math.max(...out.slice(20000, 23990).map(Math.abs))).toBeLessThan(0.001);
    expect(difference(out.slice(24000), l.slice(24000), 200, 20000)).toBeLessThan(0.001);
  });

  it('stays finite at the ends of every range', () => {
    for (const mode of ['one-shot', 'gate', 'loop'])
      for (const direction of ['forward', 'reverse'])
        for (const [tune, root] of [
          [-24, 127],
          [24, 0],
        ]) {
          const p = imported(sine(440, 0.05), undefined, SR, { mode, direction, tune, root });
          for (const x of play(p, 0, 0.1).left) if (!Number.isFinite(x)) throw new Error(mode);
        }
  });
});

describe('sounds in a project', () => {
  const sound = imported(sine(440, 0.1));
  const deviceId = sound.devices[0]!.id;

  it('survives a file, and an older file gets an empty list', () => {
    const back = parseProject(serializeProject(sound));
    expect(back).toEqual({ ok: true, value: sound });
    const { samples: _, ...old } = project('loop');
    const params: Record<string, unknown> = { ...sound.devices[0]!.params };
    delete params.loopFade;
    const third = { ...sound, schemaVersion: 3, devices: [{ ...sound.devices[0]!, params }] };
    expect(parseProject(JSON.stringify(third))).toEqual({ ok: true, value: sound });
    const read = parseProject(JSON.stringify({ ...old, schemaVersion: 2 }));
    expect(read.ok && read.value.samples).toEqual([]);
  });

  it('refuses data that does not fit', () => {
    const { data } = sound.samples[0]!;
    const broken = (change: object) =>
      parseProject(JSON.stringify({ ...sound, samples: [{ ...sound.samples[0]!, ...change }] })).ok;
    expect(broken({})).toBe(true);
    expect(broken({ frames: 5 })).toBe(false);
    expect(broken({ data: `!${data.slice(1)}` })).toBe(false);
    expect(broken({ id: 'other' })).toBe(false);
    const synth = project('one-shot');
    const r = applyBatch(synth, {
      expectedRevision: 0,
      commands: [{ op: 'device.setSample', deviceId: 'sfx-synth', sampleId: null }],
    });
    expect(r.ok).toBe(false);
  });

  it('a sound goes with the last sampler that uses it', () => {
    const [first] = sound.samples;
    const other = edit(sound, ...loadCommands(wavOf(sine(220, 0.1)), 'Other', deviceId, 'other'));
    expect(other.samples.map((s) => s.name)).toEqual(['Other']);
    const shared = edit(
      sound,
      { op: 'track.add', id: 'two', name: 'Two', instrument: 'sampler', instrumentId: 'two-s' },
      { op: 'device.setSample', deviceId: 'two-s', sampleId: first!.id },
    );
    const less = edit(shared, { op: 'device.remove', deviceId });
    expect(less.samples).toHaveLength(1);
    expect(edit(less, { op: 'track.remove', trackId: 'two' }).samples).toHaveLength(0);
  });

  it('does not print the data in a diff', () => {
    expect(JSON.stringify(diffProjects(project(), sound)).length).toBeLessThan(5000);
    expect(JSON.stringify(withoutSampleData(sound)).length).toBeLessThan(5000);
  });

  it('sends the data to the audio thread once, and again after it was forgotten', () => {
    const [send, receive] = [createSender(), createReceiver()];
    const size = (p: Project) => {
      const wire = send(compile(p));
      const sent = wire.tracks[0]?.instrument?.sounds?.main?.data.length;
      const got = receive(structuredClone(wire));
      expect(got).toEqual(compile(p));
      return sent;
    };
    const moved = edit(sound, { op: 'track.update', trackId: sound.tracks[0]!.id, gain: -3 });
    expect(size(sound)).toBe(9600);
    expect(size(moved)).toBe(0);
    expect(size(project())).toBeUndefined();
    expect(size(sound)).toBe(9600);
  });

  it('a long sound does not slow the edits down', () => {
    const p = imported(sine(100, 50));
    const change: Command = { op: 'track.update', trackId: p.tracks[0]!.id, gain: -3 };
    compile(p);
    const from = performance.now();
    for (let i = 0; i < 20; i++) compile(edit(p, change));
    expect((performance.now() - from) / 20).toBeLessThan(20);
  });
});
