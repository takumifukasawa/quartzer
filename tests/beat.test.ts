import { describe, expect, it } from 'vitest';
import type { Command } from '../src/commands/batch.ts';
import { FILLS, GROOVES, HITS } from '../src/procedural/beat-grooves.ts';
import { resolveClipNotes, resolveEvents } from '../src/procedural/resolve.ts';
import { BEAT_STYLES } from '../src/project/beat-rules.ts';
import { drumAt } from '../src/project/devices/drums.ts';
import type { BeatGenerator, Note, Project } from '../src/project/schema.ts';
import { TICKS_PER_BAR } from '../src/project/time.ts';
import { edit, project } from './helpers.ts';

type Rules = Partial<Extract<Command, { op: 'beat.add' }>>;
const beat = (more: Rules = {}, bars = 8) =>
  edit(
    project('loop'),
    { op: 'clip.update', clipId: 'drums-1', duration: TICKS_PER_BAR * bars },
    { op: 'beat.add', id: 'beat', clipId: 'drums-1', seed: 3, ...more },
  );
const update = (p: Project, more: Partial<BeatGenerator>) =>
  edit(p, { op: 'generator.update', generatorId: 'beat', ...more } as Command);
const notes = (p: Project, clipId = 'drums-1') =>
  resolveClipNotes(
    p,
    p.clips.find((c) => c.id === clipId)!,
  );
/** the notes of a bar, counted from its start */
const bar = (all: readonly Note[], n: number) =>
  all
    .filter((x) => Math.floor(x.start / TICKS_PER_BAR) === n)
    .map(({ pitch, start, velocity }) => ({ pitch, start: start % TICKS_PER_BAR, velocity }));

describe('the tables', () => {
  it('have whole bars and known letters', () => {
    for (const { lines, rolls } of Object.values(GROOVES))
      for (const line of [...Object.values(lines), ...(rolls ? [rolls] : [])]) {
        expect([16, 32], line).toContain(line.length);
        for (const c of line) expect(c === '.' || c in HITS, line).toBe(true);
      }
    for (const fill of FILLS) {
      expect(new Set(Object.values(fill).map((l) => l.length)).size).toBe(1);
      expect([4, 8]).toContain(Object.values(fill)[0]!.length);
    }
  });
});

describe('beat', () => {
  it.each(BEAT_STYLES)(
    '%s: only sounds of the kit, one per place, the same every time',
    (style) => {
      const p = beat({ style, density: 1, change: 1, fillEvery: 2 });
      const n = notes(p);
      expect(n.every((x) => drumAt(x.pitch))).toBe(true);
      expect(new Set(n.map((x) => x.id)).size).toBe(n.length);
      expect(n.every((x) => x.start < TICKS_PER_BAR * 8 && Number.isInteger(x.start))).toBe(true);
      expect(notes(structuredClone(p))).toEqual(n);
      const at = (pitch: number) => new Set(n.filter((x) => x.pitch === pitch).map((x) => x.start));
      expect([...at(42)].filter((t) => at(46).has(t))).toEqual([]);
    },
  );

  it.each(BEAT_STYLES)('%s: density adds notes and never takes one away', (style) => {
    const at = (density: number) =>
      new Set(notes(beat({ style, density, change: 0.4 })).map((x) => x.id));
    const [none, half, full] = [at(0), at(0.5), at(1)];
    expect(none.size).toBeGreaterThan(8);
    expect(half.size).toBeGreaterThan(none.size);
    expect(full.size).toBeGreaterThan(half.size);
    const closed = (id: string) => id.endsWith('closedHat');
    expect([...none].filter((id) => !half.has(id) && !closed(id))).toEqual([]);
    expect([...half].filter((id) => !full.has(id) && !closed(id))).toEqual([]);
  });

  it('change: at 0 every round is the same, above it bars differ', () => {
    const same = notes(beat({ change: 0, fillEvery: 0 }));
    for (let i = 1; i < 8; i++) expect(bar(same, i)).toEqual(bar(same, 0));
    const other = notes(beat({ change: 1, fillEvery: 0 }));
    expect(bar(other, 1)).not.toEqual(bar(other, 0));
    // the notes that make the style are there in every bar
    for (let i = 0; i < 8; i++)
      expect(
        [0, 960, 1920, 2880].every((t) =>
          bar(other, i).some((x) => x.pitch === 36 && x.start === t),
        ),
      ).toBe(true);
  });

  it('a fill ends every n-th bar, a crash follows, and a loop gets one at its start', () => {
    const crashes = (p: Project) => notes(p).filter((x) => x.pitch === 49);
    expect(crashes(beat({ fillEvery: 4 })).map((x) => x.start / TICKS_PER_BAR)).toEqual([0, 4]);
    // the fill of bar 4 is past the end: nothing leads back to the start
    expect(crashes(beat({ fillEvery: 4 }, 2))).toEqual([]);
    expect(crashes(beat({ fillEvery: 0 }))).toEqual([]);
    const plain = notes(beat({ change: 0, fillEvery: 0 }));
    const filled = notes(beat({ change: 0, fillEvery: 4 }));
    expect(bar(filled, 3)).not.toEqual(bar(plain, 3));
    expect(bar(filled, 2)).toEqual(bar(plain, 2));
  });

  it.each(BEAT_STYLES)('%s: a fill leaves the strokes the style stands on', (style) => {
    const at = (fillEvery: number, seed: number) =>
      notes(beat({ style, seed, density: 0, fillEvery })).map((x) => x.id);
    const lines = Object.entries(GROOVES[style].lines);
    for (let seed = 0; seed < 12; seed++) {
      const ids = at(1, seed);
      expect(new Set(ids).size).toBe(ids.length);
      for (const [piece, line] of lines)
        for (let s = 0; s < 32; s++)
          if (line[s % line.length] === 'X') expect(ids).toContain(`beat-${s * 2}-${piece}`);
    }
  });

  it('swing moves the second sixteenth of each pair and nothing else', () => {
    const straight = notes(beat({ swing: 0, style: 'trap', density: 1 }));
    const swung = notes(beat({ swing: 0.5, style: 'trap', density: 1 }));
    expect(swung.map((x) => x.id)).toEqual(straight.map((x) => x.id));
    straight.forEach((x, i) => {
      const late = { 0: 0, 120: 60, 240: 120, 360: 60 }[x.start % 480];
      expect(swung[i]!.start - x.start).toBe(late);
    });
  });

  it('keeps hand edits and deletions over another seed and style, and gives them back', () => {
    const p = edit(
      beat(),
      {
        op: 'note.add',
        clipId: 'drums-1',
        id: 'beat-0-kick',
        pitch: 38,
        start: 0,
        duration: 240,
        velocity: 1,
        locked: true,
      },
      { op: 'note.remove', clipId: 'drums-1', noteIds: ['beat-8-kick'] },
    );
    const q = update(p, { seed: 99, style: 'techno' });
    expect(notes(q).filter((x) => x.id === 'beat-0-kick')).toEqual([
      expect.objectContaining({ pitch: 38 }),
    ]);
    expect(notes(q).some((x) => x.id === 'beat-8-kick')).toBe(false);
    const back = edit(q, {
      op: 'note.restore',
      clipId: 'drums-1',
      noteIds: ['beat-0-kick', 'beat-8-kick'],
    });
    expect(notes(back)).toEqual(notes(update(beat(), { seed: 99, style: 'techno' })));
  });

  it('a copy sounds the same, and baking keeps the events', () => {
    const p = edit(
      beat({ change: 0.5 }),
      { op: 'note.remove', clipId: 'drums-1', noteIds: ['beat-8-kick'] },
      { op: 'clip.duplicate', clipId: 'drums-1', id: 'two' },
      { op: 'humanize.add', clipId: 'drums-1', seed: 5 },
    );
    const plain = edit(p, { op: 'generator.remove', generatorId: p.generators.at(-1)!.id });
    expect(notes(p, 'two')).toEqual(notes(plain));
    expect(notes(p)).not.toEqual(notes(plain));
    const baked = edit(p, { op: 'clip.bake', clipId: 'drums-1' });
    expect(resolveEvents(baked)).toEqual(resolveEvents(p));
  });
});
