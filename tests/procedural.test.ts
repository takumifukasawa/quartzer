import { describe, expect, it } from 'vitest';
import type { Command } from '../src/commands/batch.ts';
import { resolveClipNotes, resolveEvents } from '../src/procedural/resolve.ts';
import { variationCandidates } from '../src/procedural/variation.ts';
import type { Project, VariationGenerator } from '../src/project/schema.ts';
import { edit, project, song } from './helpers.ts';

const variationOf = (p: Project) =>
  p.generators.find((g) => g.type === 'variation') as VariationGenerator;
const candidates = (p: Project) => variationCandidates(p, variationOf(p));
const notes = (p: Project, clipId: string) =>
  resolveClipNotes(
    p,
    p.clips.find((c) => c.id === clipId)!,
  );

const sfx = () =>
  edit(project('one-shot'), {
    op: 'variation.add',
    id: 'var',
    trackId: 'sfx',
    seed: 7,
    items: [
      { deviceId: 'sfx-synth', param: 'pitchAmount', min: -24, max: 24, locked: false },
      { deviceId: 'sfx-synth', param: 'decay', min: 0.05, max: 1, locked: false },
      { deviceId: 'sfx-synth', param: 'noise', min: 0, max: 1, locked: false },
    ],
  });

describe('variation', () => {
  it('gives the same four candidates for the same seed, all in range and different', () => {
    const p = sfx();
    const a = candidates(p);
    expect(candidates(structuredClone(p))).toEqual(a);
    expect(a).toHaveLength(4);
    expect(new Set(a.map((c) => JSON.stringify(c.values))).size).toBe(4);
    for (const c of a) {
      expect(c.values[1]!.value).toBeGreaterThanOrEqual(0.05);
      expect(c.values[1]!.value).toBeLessThanOrEqual(1);
    }
  });
  it('keeps a locked value and leaves the other streams alone', () => {
    const p = sfx();
    const locked = edit(p, {
      op: 'variation.setItem',
      generatorId: 'var',
      deviceId: 'sfx-synth',
      param: 'decay',
      locked: true,
    });
    candidates(locked).forEach((c, i) => {
      expect(c.values[1]!.value).toBe(0.2);
      expect(c.values[0]).toEqual(candidates(p)[i]!.values[0]);
    });
    const reseeded = edit(locked, { op: 'generator.update', generatorId: 'var', seed: 8 });
    expect(candidates(reseeded).every((c) => c.values[1]!.value === 0.2)).toBe(true);
    expect(candidates(reseeded)[0]!.values[0]).not.toEqual(candidates(locked)[0]!.values[0]);
  });
  it('does not change when another track is edited', () => {
    const p = sfx();
    const q = edit(p, { op: 'track.add', name: 'Other' });
    expect(candidates(q)).toEqual(candidates(p));
  });
  it('adopts, saves with seed and values, and recalls', () => {
    const p = sfx();
    const c = candidates(p)[2]!;
    const q = edit(
      p,
      { op: 'variation.save', generatorId: 'var', candidate: 2, name: 'Zap', id: 'zap' },
      { op: 'variation.adopt', generatorId: 'var', candidate: 2 },
    );
    const synth = q.devices[0]!;
    for (const v of c.values) expect(synth.params[v.param]).toBe(v.value);
    expect(variationOf(q).saved).toEqual([
      { id: 'zap', name: 'Zap', seed: 7, candidate: 2, values: c.values },
    ]);
    const later = edit(
      q,
      { op: 'device.update', deviceId: 'sfx-synth', params: { decay: 3 } },
      { op: 'variation.recall', generatorId: 'var', savedId: 'zap' },
    );
    expect(later.devices[0]!.params).toEqual(synth.params);
  });
});

describe('note rules', () => {
  const pattern = (more: Partial<Extract<Command, { op: 'pattern.add' }>> = {}) =>
    edit(project('loop'), {
      op: 'pattern.add',
      id: 'pat',
      clipId: 'lead-1',
      seed: 3,
      density: 1,
      ...more,
    });

  it('writes notes from the scale and repeats them', () => {
    const p = pattern();
    const n = notes(p, 'lead-1');
    expect(n).toHaveLength(32);
    expect(n.every((x) => [0, 3, 5, 7, 10].includes((x.pitch - 57) % 12))).toBe(true);
    expect(notes(structuredClone(p), 'lead-1')).toEqual(n);
  });
  it('keeps hand edits and deletions over another seed', () => {
    const p = edit(
      pattern(),
      {
        op: 'note.add',
        clipId: 'lead-1',
        id: 'step-3',
        pitch: 99,
        start: 720,
        duration: 100,
        velocity: 1,
        locked: true,
      },
      { op: 'note.remove', clipId: 'lead-1', noteIds: ['step-5'] },
      { op: 'generator.update', generatorId: 'pat', seed: 1234 },
    );
    const n = notes(p, 'lead-1');
    expect(n.filter((x) => x.id === 'step-3')).toEqual([expect.objectContaining({ pitch: 99 })]);
    expect(n.some((x) => x.id === 'step-5')).toBe(false);
    expect(n).toHaveLength(31);
  });
  it('humanizes all but the locked notes, and bakes to the same events', () => {
    const p = edit(
      song(),
      { op: 'note.update', clipId: 'lead-1', noteId: 'lead-n1', locked: true },
      { op: 'humanize.add', id: 'hum', clipId: 'lead-1', seed: 5, swing: 0.3 },
    );
    const n = notes(p, 'lead-1');
    const stored = p.clips.find((c) => c.id === 'lead-1')!.notes;
    expect(n[1]).toEqual(stored[1]);
    expect(n.filter((x, i) => x.velocity !== stored[i]!.velocity).length).toBeGreaterThan(20);
    const reseeded = edit(p, { op: 'generator.update', generatorId: 'hum', seed: 6 });
    expect(notes(reseeded, 'lead-1')[1]).toEqual(stored[1]);
    expect(notes(reseeded, 'lead-1')[2]).not.toEqual(n[2]);
    const baked = edit(p, { op: 'clip.bake', clipId: 'lead-1' });
    expect(baked.generators).toHaveLength(0);
    expect(resolveEvents(baked)).toEqual(resolveEvents(p));
  });
  it('another clip or note does not shift the streams', () => {
    const p = edit(song(), { op: 'humanize.add', id: 'hum', clipId: 'lead-1' });
    const q = edit(
      p,
      { op: 'note.remove', clipId: 'lead-1', noteIds: ['lead-n0'] },
      { op: 'track.remove', trackId: 'bass' },
    );
    expect(notes(q, 'lead-1')).toEqual(notes(p, 'lead-1').slice(1));
  });
});

it('a tempo change keeps the length of clips in seconds', () => {
  const p = edit(project('one-shot'), {
    op: 'note.add',
    clipId: 'sfx-1',
    pitch: 60,
    start: 0.1,
    duration: 0.25,
    velocity: 100,
  });
  const q = edit(p, { op: 'tempo.set', bpm: 60 });
  expect(resolveEvents(q)).toEqual(resolveEvents(p));
});

describe('copies of clips with rules', () => {
  const rules = () =>
    edit(
      project('loop'),
      { op: 'pattern.add', id: 'pat', clipId: 'lead-1', seed: 3 },
      { op: 'humanize.add', id: 'hum', clipId: 'lead-1', seed: 5 },
    );

  it('sound like the original, also a copy of a copy without the original', () => {
    const p = edit(rules(), { op: 'clip.duplicate', clipId: 'lead-1', id: 'two' });
    const original = notes(p, 'lead-1');
    expect(original.length).toBeGreaterThan(4);
    expect(notes(p, 'two')).toEqual(original);
    const alone = edit(p, { op: 'clip.remove', clipId: 'lead-1' });
    const third = edit(alone, { op: 'clip.duplicate', clipId: 'two', id: 'three' });
    expect(notes(third, 'three')).toEqual(original);
  });

  it('go their own way with another seed', () => {
    const p = edit(rules(), { op: 'clip.duplicate', clipId: 'lead-1', id: 'two' });
    const copy = p.generators.find((g) => g.type === 'pattern' && g.clipId === 'two')!;
    const reseeded = edit(p, { op: 'generator.update', generatorId: copy.id, seed: 99 });
    expect(notes(reseeded, 'two')).not.toEqual(notes(reseeded, 'lead-1'));
    expect(notes(reseeded, 'lead-1')).toEqual(notes(p, 'lead-1'));
  });

  it('leave the notes of projects made before as they were', () => {
    // written down from the version before `stream` existed
    const p = edit(project('loop'), { op: 'pattern.add', id: 'pat', clipId: 'lead-1', seed: 3 });
    expect(
      notes(p, 'lead-1')
        .map((n) => `${n.id}:${n.pitch}`)
        .join(' '),
    ).toBe(
      'step-1:72 step-2:69 step-3:62 step-6:69 step-7:69 step-8:72 step-9:67 step-10:62 step-11:62 step-12:62 step-13:69 step-15:74 step-16:64 step-17:69 step-18:69 step-19:74 step-20:67 step-21:67 step-22:67 step-23:72 step-24:72 step-25:64 step-26:64 step-27:69 step-29:64 step-31:62',
    );
  });
});
