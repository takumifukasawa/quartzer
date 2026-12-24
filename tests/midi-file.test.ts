import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCli } from '../src/cli/run.ts';
import { importCommands, projectToMidi, readMidi } from '../src/commands/midi-file.ts';
import { readSmf, SmfError } from '../src/commands/smf.ts';
import { resolveEvents } from '../src/procedural/resolve.ts';
import type { Project } from '../src/project/schema.ts';
import { edit, project, song } from './helpers.ts';

let n = 0;
const read = (bytes: Uint8Array) => readMidi(bytes, () => `x${n++}`);
const sounding = (p: Project) =>
  resolveEvents(p)
    .map((e) => [
      e.pitch,
      e.velocity,
      Number(e.start.toFixed(4)),
      Number(e.duration.toFixed(4)),
      p.tracks.findIndex((t) => t.id === e.trackId),
    ])
    .sort((a, b) => a[2]! - b[2]! || a[4]! - b[4]! || a[0]! - b[0]!);

const chars = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const size = (v: number) => [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const smf = (tracks: number[][], { format = 1, division = [0, 96] } = {}) =>
  new Uint8Array([
    ...[...chars('MThd'), 0, 0, 0, 6, 0, format, 0, tracks.length, ...division],
    ...tracks.flatMap((t) => [...chars('MTrk'), ...size(t.length), ...t]),
  ]);
const END = [0, 0xff, 0x2f, 0];

describe('round trip', () => {
  it('a song comes back as the same notes at the same times', () => {
    const p = song();
    const midi = read(projectToMidi(p));
    expect(midi).toMatchObject({ bpm: 120, warnings: [] });
    expect(midi.parts.map((x) => [x.name, x.drums])).toEqual([
      ['Lead', false],
      ['Bass', false],
      ['Drums', true],
    ]);
    const q = edit(project('empty'), ...importCommands(midi, true));
    expect(sounding(q)).toEqual(sounding(p));
  });

  it('keeps the tempo, notes of rules, swing, and clips in seconds', () => {
    const p = edit(
      project('loop'),
      { op: 'tempo.set', bpm: 93.5 },
      { op: 'pattern.add', clipId: 'lead-1', seed: 4, density: 1 },
      { op: 'beat.add', clipId: 'drums-1', seed: 4, style: 'boom bap', density: 1 },
      {
        op: 'clip.add',
        trackId: 'bass',
        start: 7680,
        timeBase: 'seconds',
        duration: 1,
        notes: [{ pitch: 40, start: 0.25, duration: 5, velocity: 80 }],
      },
    );
    const midi = read(projectToMidi(p));
    expect(midi.bpm).toBe(93.5);
    const q = edit(project('empty'), ...importCommands(midi, true));
    // by track and pitch: rounding to ticks may swap notes that begin together
    const byKey = (x: Project) =>
      sounding(x).sort((m, n) => m[4]! - n[4]! || m[0]! - n[0]! || m[2]! - n[2]!);
    const [a, b] = [byKey(p), byKey(q)];
    expect(b).toHaveLength(a.length);
    let cut = 0;
    a.forEach((x, i) => {
      const next = a[i + 1];
      const room = next && next[4] === x[4] && next[0] === x[0] ? next[2]! - x[2]! : Infinity;
      // the hi-hats of this beat overlap; a key cannot go down twice, so the first one ends
      if (room < x[3]!) cut += 1;
      const want = [x[0]!, x[1]!, x[2]!, Math.min(x[3]!, room), x[4]!];
      // whole ticks: within a millisecond
      want.forEach((v, k) => expect(Math.abs(v - b[i]![k]!)).toBeLessThan(0.001));
    });
    expect(cut).toBe(2);
    expect(a.length).toBeGreaterThan(60);
  });

  it('a key that is struck again while it sounds ends first', () => {
    const p = edit(
      project('loop'),
      ...[0, 480].map((start) => ({
        op: 'note.add' as const,
        clipId: 'lead-1',
        pitch: 60,
        start,
        duration: 960,
        velocity: 90,
      })),
    );
    expect(readSmf(projectToMidi(p)).tracks[1]!.notes).toMatchObject([
      { start: 0, end: 480 },
      { start: 480, end: 1440 },
    ]);
  });

  it('a new clip begins on the bar of its first note', () => {
    const p = edit(project('loop'), {
      op: 'clip.add',
      trackId: 'lead',
      start: 3840 * 5,
      timeBase: 'ticks',
      duration: 3840,
      notes: [{ pitch: 60, start: 960, duration: 240, velocity: 90 }],
    });
    const q = edit(project('empty'), ...importCommands(read(projectToMidi(p)), true));
    expect(q.clips).toMatchObject([{ start: 3840 * 5, duration: 3840, notes: [{ start: 960 }] }]);
  });
});

describe('files of others', () => {
  it('reads running status, a note on without velocity, programs, several channels in one track', () => {
    const track = [
      ...[0, 0xff, 0x03, 4, ...chars('Band')],
      ...[0, 0xc0, 33, 0, 0xb0, 7, 100, 0, 0xf0, 2, 1, 0xf7],
      ...[0, 0x90, 40, 80, 48, 40, 0, 0, 43, 90, 0x60, 43, 0],
      ...[0, 0x99, 36, 100, 0x81, 0x40, 36, 0],
      ...END,
    ];
    const midi = read(smf([track], { format: 0 }));
    expect(midi.parts.map((p) => [p.name, p.notes, p.drums])).toEqual([
      ['Band ch 1', 2, false],
      ['Band ch 10', 1, true],
    ]);
    const p = edit(project('empty'), ...importCommands(midi, true));
    // 96 ticks a beat become 960
    expect(p.clips[0]!.notes).toMatchObject([
      { pitch: 40, start: 0, duration: 480, velocity: 80 },
      { pitch: 43, start: 480, duration: 960 },
    ]);
    expect(p.clips[1]!.notes).toMatchObject([{ pitch: 36, start: 1440, duration: 1920 }]);
    expect(p.devices.map((d) => d.type)).toEqual(['synth', 'drums']);
    // a bass program gets a bass sound; no tempo in the file changes nothing
    expect(p.devices[0]!.params.cutoff).toBe(220);
    expect(p.tempo.bpm).toBe(120);
  });

  it('says what is lost: tempo changes, other metres, drums without a sound', () => {
    const tempo = (ms: number) => [0xff, 0x51, 3, ...size(ms * 1000).slice(1)];
    const first = [
      ...[0, ...tempo(500), 0, 0xff, 0x58, 4, 3, 2, 24, 8, 96, ...tempo(400)],
      ...[0, 0x99, 60, 90, 10, 60, 0, ...END],
    ];
    const midi = read(smf([first]));
    expect(midi.bpm).toBe(120);
    expect(midi.warnings).toHaveLength(3);
  });

  it('reads names in UTF-8 and in Shift_JIS', () => {
    const named = (bytes: number[]) =>
      read(smf([[0, 0xff, 0x03, bytes.length, ...bytes, 0, 0x90, 60, 90, 9, 60, 0, ...END]]))
        .parts[0]!.name;
    expect(named([...new TextEncoder().encode('ピアノ')])).toBe('ピアノ');
    expect(named([0x83, 0x73, 0x83, 0x41, 0x83, 0x6d])).toBe('ピアノ');
  });

  it('refuses what it cannot read, and never fails in another way', () => {
    const good = projectToMidi(song());
    expect(() => read(new Uint8Array())).toThrow('not a MIDI file');
    expect(() => read(new TextEncoder().encode('{"format":"quartzer"}'))).toThrow(SmfError);
    expect(() => read(smf([END], { format: 2 }))).toThrow('format 2');
    expect(() => read(smf([END], { division: [0xe7, 40] }))).toThrow('film frames');
    expect(() => read(good.slice(0, 200))).toThrow('too early');
    // any damage gives either a file or a reason
    for (let i = 0; i < 3000; i++) {
      const bad = good.slice(0, 600);
      bad[(i * 7) % 600] = (i * 31) & 255;
      bad[(i * 13) % 600] = (i * 17) & 255;
      try {
        read(bad);
      } catch (e) {
        expect(e).toBeInstanceOf(SmfError);
      }
    }
  });
});

it('the command line writes a file and makes a project of one', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'quartzer-midi-'));
  const [from, mid, to] = ['a.quartzer.json', 'My song.mid', 'b.quartzer.json'].map((f) =>
    join(dir, f),
  ) as [string, string, string];
  const cli = async (...argv: string[]) => {
    let text = '';
    const add = (t: string) => (text += t);
    return { code: await runCli(argv, { out: add, err: add }), text };
  };
  await writeFile(from, JSON.stringify(song()));
  expect((await cli('midi-export', from, '--out', mid)).code).toBe(0);
  const made = await cli('midi-import', mid, '--out', to);
  expect(made.code).toBe(0);
  expect(JSON.parse(made.text)).toMatchObject({ name: 'My song', tempo: { bpm: 120 } });
  expect((await cli('midi-import', mid, '--out', to)).code).toBe(2);
  expect((await cli('midi-import', from, '--out', join(dir, 'c.json'))).code).toBe(1);
});
