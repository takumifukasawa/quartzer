import { describe, expect, it } from 'vitest';
import { applyBatch, COMMANDS } from '../src/commands/batch.ts';
import { commandCatalog } from '../src/commands/catalog.ts';
import { diffProjects } from '../src/commands/diff.ts';
import {
  migrate,
  parseProject,
  serializeProject,
  validateProject,
} from '../src/project/validate.ts';
import { edit, project, song } from './helpers.ts';

const fail = (r: ReturnType<typeof applyBatch>) => {
  if (r.ok) throw new Error('expected a refusal');
  return r.problems;
};

describe('applyBatch', () => {
  it('raises the revision by one per batch and leaves the input alone', () => {
    const before = project('loop');
    const copy = structuredClone(before);
    const after = edit(
      before,
      { op: 'track.update', trackId: 'lead', gain: -6 },
      { op: 'tempo.set', bpm: 90 },
    );
    expect(after.revision).toBe(before.revision + 1);
    expect(before).toEqual(copy);
    // untouched parts are the same objects
    expect(after.clips).toBe(before.clips);
  });

  it('refuses a stale revision', () => {
    const p = edit(project('loop'), { op: 'tempo.set', bpm: 90 });
    const r = applyBatch(p, { expectedRevision: 0, commands: [{ op: 'tempo.set', bpm: 100 }] });
    expect(fail(r)[0]?.code).toBe('stale-revision');
  });

  it('applies nothing when one command has an unknown id, and names it', () => {
    const p = project('loop');
    const r = applyBatch(p, {
      expectedRevision: 0,
      commands: [
        { op: 'track.update', trackId: 'lead', gain: -6 },
        { op: 'track.update', trackId: 'ghost', gain: -6 },
      ],
    });
    expect(fail(r)).toEqual([
      {
        code: 'unknown-id',
        index: 1,
        op: 'track.update',
        targetId: 'ghost',
        message: 'track "ghost" does not exist',
      },
    ]);
    expect(p.tracks[0]?.gain).toBe(0);
  });

  it('refuses values out of range, unknown commands, unknown arguments and prototype names', () => {
    const p = project('loop');
    const run = (command: object) =>
      fail(applyBatch(p, { expectedRevision: 0, commands: [command] }));
    expect(run({ op: 'track.update', trackId: 'lead', gain: 40 })[0]?.path).toBe('gain');
    expect(run({ op: 'nope' })[0]?.code).toBe('unknown-op');
    expect(run({ op: 'toString' })[0]?.code).toBe('unknown-op');
    expect(run({ op: 'tempo.set', bpm: 100, x: 1 })[0]?.code).toBe('invalid-argument');
    expect(
      run({ op: 'device.update', deviceId: 'lead-synth', params: { cutoff: 1 } })[0],
    ).toMatchObject({ code: 'out-of-range', targetId: 'lead-synth' });
    expect(
      run({ op: 'device.update', deviceId: 'lead-synth', params: { constructor: 1 } })[0]?.code,
    ).toBe('out-of-range');
  });

  it('gives the same new ids for the same batch on the same revision', () => {
    const batch = { expectedRevision: 0, commands: [{ op: 'track.add', name: 'A' }] };
    expect(applyBatch(project(), batch)).toEqual(applyBatch(project(), batch));
  });

  it('removes what belongs to a removed track', () => {
    const p = edit(song(), { op: 'track.remove', trackId: 'bass' });
    expect(p.clips.some((c) => c.trackId === 'bass')).toBe(false);
    expect(p.automation).toHaveLength(0);
    expect(validateProject(p).ok).toBe(true);
  });

  it('moves effects within their chain', () => {
    const p = edit(song(), { op: 'device.move', deviceId: 'lead-verb', index: 0 });
    const effects = p.devices.filter((d) => d.trackId === 'lead').map((d) => d.type);
    expect(effects).toEqual(['synth', 'reverb', 'delay']);
  });
});

describe('diff', () => {
  it('lists changes by id', () => {
    const p = project('loop');
    const q = edit(
      p,
      { op: 'track.update', trackId: 'lead', gain: -6 },
      {
        op: 'note.add',
        clipId: 'lead-1',
        id: 'a',
        pitch: 60,
        start: 0,
        duration: 240,
        velocity: 90,
      },
    );
    expect(diffProjects(p, q)).toEqual([
      {
        kind: 'changed',
        entity: 'tracks',
        id: 'lead',
        name: 'Lead',
        path: 'gain',
        before: 0,
        after: -6,
      },
      expect.objectContaining({ kind: 'added', entity: 'clips', id: 'lead-1', path: 'notes[a]' }),
    ]);
  });
});

describe('files', () => {
  it('survives a round trip', () => {
    const p = song();
    expect(parseProject(serializeProject(p))).toEqual({ ok: true, value: p });
  });
  it('refuses broken, foreign and newer files', () => {
    expect(parseProject('{').ok).toBe(false);
    expect(parseProject('{}').ok).toBe(false);
    expect(parseProject(JSON.stringify({ ...project(), schemaVersion: 99 }))).toMatchObject({
      problems: [{ code: 'unsupported-version' }],
    });
  });
  it('runs migrations in order', () => {
    const r = migrate(
      { format: 'quartzer', schemaVersion: 1 },
      { 1: (d) => ({ ...d, a: 1 }), 2: (d) => ({ ...d, b: d.a }) },
      3,
    );
    expect(r).toEqual({ ok: true, value: { format: 'quartzer', schemaVersion: 3, a: 1, b: 1 } });
  });
});

it('the catalogue describes every command as JSON', () => {
  const c = JSON.parse(JSON.stringify(commandCatalog()));
  expect(c.commands).toHaveLength(Object.keys(COMMANDS).length);
  expect(
    c.commands.find((x: { op: string }) => x.op === 'track.update').args.properties.gain,
  ).toMatchObject({
    minimum: -60,
    maximum: 6,
    unit: 'dB',
  });
});
