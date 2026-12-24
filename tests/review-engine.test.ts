import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCli } from '../src/cli/run.ts';
import type { Command } from '../src/commands/batch.ts';
import { diffProjects } from '../src/commands/diff.ts';
import { compile } from '../src/engine/compile.ts';
import { render } from '../src/engine/render.ts';
import { resolveEvents } from '../src/procedural/resolve.ts';
import { ticksToSeconds } from '../src/project/time.ts';
import type { Project } from '../src/project/schema.ts';
import { edit, project } from './helpers.ts';

/** Faults that a review found on 2026-12-24. */
const SR = 48000;
const note = (clipId: string, start: number, duration: number, pitch = 60): Command => ({
  op: 'note.add',
  clipId,
  pitch,
  start,
  duration,
  velocity: 100,
});
const loop = (p: Project, start: number, end: number) => {
  const at = (t: number) => ticksToSeconds(t, p.tempo.bpm);
  const [file] = render({
    plan: compile(p),
    sampleRate: SR,
    start: at(start),
    end: at(end),
    mode: 'loop',
  });
  return file!.left;
};
const rms = (x: Float32Array, from: number, to: number) => {
  const part = x.subarray(from * SR, to * SR);
  return Math.sqrt(part.reduce((s, v) => s + v * v, 0) / part.length);
};

describe('loops', () => {
  it('a note as long as the loop fades by its release at the seam', () => {
    const pad = (length: number) =>
      loop(
        edit(
          project('loop'),
          { op: 'device.applyPreset', deviceId: 'lead-synth', preset: 'warmPad' },
          note('lead-1', 0, length),
        ),
        0,
        7680,
      );
    const [full, shorter] = [pad(7680), pad(7679)];
    expect(rms(full, 0.01, 0.03) / rms(shorter, 0.01, 0.03)).toBeGreaterThan(0.8);
  });

  it('a hit at the very end stays outside at every tempo', () => {
    for (const bpm of [65, 69, 93.5, 120, 133]) {
      const p = edit(
        project('loop'),
        { op: 'tempo.set', bpm },
        { op: 'clip.update', clipId: 'drums-1', duration: 3840 * 5 },
        note('drums-1', 3840 * 3, 240, 49),
        note('drums-1', 3840 * 2, 240, 49),
      );
      expect(loop(p, 0, 3840 * 2).every((v) => v === 0)).toBe(true);
      expect(loop(p, 3840, 3840 * 2).every((v) => v === 0)).toBe(true);
      const only = edit(p, {
        op: 'note.remove',
        clipId: 'drums-1',
        noteIds: [p.clips.find((c) => c.id === 'drums-1')!.notes[1]!.id],
      });
      expect(loop(only, 3840 * 2, 3840 * 3).every((v) => v === 0)).toBe(true);
    }
  });

  it('an automated carrier meets its beginning', () => {
    for (const [type, param, a, b] of [
      ['ringmod', 'frequency', 50, 733],
      ['freqshift', 'shift', 20, 611],
    ] as const) {
      const p = edit(
        project('loop'),
        { op: 'device.update', deviceId: 'lead-synth', params: { wave: 'sine', sustain: 1 } },
        { op: 'device.add', id: 'fx', trackId: 'lead', type, params: { mix: 1 } },
        {
          op: 'automation.add',
          trackId: 'lead',
          target: { kind: 'device', deviceId: 'fx', param },
          points: [
            { tick: 0, value: a },
            { tick: 7680, value: b },
          ],
        },
        note('lead-1', 0, 7680),
      );
      // two loops of one length: the second round has to repeat the first
      const twice = edit(p, { op: 'clip.update', clipId: 'lead-1', duration: 7680 });
      const once = loop(twice, 0, 7680);
      const jump = Math.abs(once[0]! - once.at(-1)!);
      let steepest = 0;
      for (let i = once.length - 4800; i < once.length; i++)
        steepest = Math.max(steepest, Math.abs(once[i]! - once[i - 1]!));
      expect(jump).toBeLessThan(steepest * 1.5);
    }
  });
});

it('humanize leaves notes behind the end of a shortened clip alone', () => {
  const p = edit(
    project('loop'),
    ...[0, 960, 3840, 4800, 5760].map((t) => note('lead-1', t, 240)),
    { op: 'humanize.add', id: 'h', clipId: 'lead-1', seed: 1 },
    { op: 'clip.update', clipId: 'lead-1', duration: 3840 },
  );
  expect(resolveEvents(p)).toHaveLength(2);
  const back = edit(
    p,
    { op: 'clip.bake', clipId: 'lead-1' },
    { op: 'clip.update', clipId: 'lead-1', duration: 7680 },
  );
  const starts = back.clips.find((c) => c.id === 'lead-1')!.notes.map((n) => n.start);
  expect(starts.slice(2)).toEqual([3840, 4800, 5760]);
});

it('moving an effect is a change that an agent sees', () => {
  const p = edit(
    project('loop'),
    { op: 'device.add', id: 'x', trackId: 'lead', type: 'drive' },
    { op: 'device.add', id: 'y', trackId: 'lead', type: 'reverb' },
  );
  const moved = edit(p, { op: 'device.move', deviceId: 'y', index: 0 });
  expect(diffProjects(p, moved)).toEqual([
    {
      kind: 'changed',
      entity: 'devices',
      name: 'Lead',
      path: 'order',
      before: ['lead-synth', 'x', 'y'],
      after: ['lead-synth', 'y', 'x'],
    },
  ]);
});

it('many notes are edited and removed at once in reasonable time', () => {
  const ids = Array.from({ length: 4000 }, (_, i) => `n${i}`);
  const p = edit(
    project('loop'),
    ...ids.map((id, i): Command => ({ ...note('lead-1', i, 10), id }) as Command),
  );
  const begin = performance.now();
  const up = edit(
    p,
    ...ids.map((noteId): Command => ({
      op: 'note.update',
      clipId: 'lead-1',
      noteId,
      pitch: 61,
    })),
  );
  const gone = edit(up, { op: 'note.remove', clipId: 'lead-1', noteIds: ids.slice(1) });
  // it took about 8 s
  expect(performance.now() - begin).toBeLessThan(2000);
  expect(up.clips[0]!.notes.every((n) => n.pitch === 61)).toBe(true);
  expect(gone.clips[0]!.notes.map((n) => n.id)).toEqual(['n0']);
});

it('the command line does not make a project that it cannot open', async () => {
  const file = join(await mkdtemp(join(tmpdir(), 'quartzer-')), 'a.json');
  const io = { out: () => {}, err: () => {} };
  expect(await runCli(['new', file, '--name', 'x'.repeat(90)], io)).toBe(1);
  expect(await runCli(['new', file, '--name', 'fine'], io)).toBe(0);
});
