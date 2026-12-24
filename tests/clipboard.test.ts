import { expect, test } from 'vitest';
import { createClipboard } from '../src/editor/clipboard.ts';
import { createSession } from '../src/editor/store/session.ts';
import { createStore, INITIAL_VIEW, type ViewState } from '../src/editor/store/view.ts';
import { clipGenerators, resolveClipNotes } from '../src/procedural/resolve.ts';
import type { Project } from '../src/project/schema.ts';
import { edit, project } from './helpers.ts';

const setup = (p: Project, clipId: string, trackId: string) => {
  const session = createSession(p);
  const view = createStore<ViewState>({ ...INITIAL_VIEW, clipId, trackId, tab: 'notes' });
  const clip = (id: string) => session.get().project.clips.find((c) => c.id === id)!;
  return { session, view, clip, board: createClipboard(session, view) };
};
const loop = () =>
  edit(
    project('loop'),
    ...[0, 480].map((start, i) => ({
      op: 'note.add' as const,
      clipId: 'lead-1',
      id: `n${i}`,
      pitch: 60 + i,
      start,
      duration: 240,
      velocity: 90,
    })),
  );
const times = (notes: readonly { start: number }[]) => notes.map((n) => n.start);

test('notes go to the start position, and pasted again after themselves', () => {
  const { session, view, clip, board } = setup(loop(), 'lead-1', 'lead');
  expect(board.paste()).toBe(false);
  view.set({ noteIds: ['n0', 'n1'] });
  board.copy();
  view.set({ cursor: 1920 });
  board.paste();
  expect(times(clip('lead-1').notes)).toEqual([0, 480, 1920, 2400]);
  expect(view.get().noteIds).toHaveLength(2);
  board.paste();
  expect(times(clip('lead-1').notes).slice(4)).toEqual([2640, 3120]);
  session.undo();
  session.undo();
  board.paste();
  expect(times(clip('lead-1').notes)).toEqual([0, 480, 1920, 2400]);
});

test('cut notes go into another clip; outside of it the start position means its beginning', () => {
  const { session, view, clip, board } = setup(loop(), 'lead-1', 'lead');
  view.set({ noteIds: ['n1'] });
  board.cut();
  expect(clip('lead-1').notes.map((n) => n.id)).toEqual(['n0']);
  view.set({ clipId: 'bass-1', trackId: 'bass', cursor: 3840 * 50 });
  board.paste();
  expect(clip('bass-1').notes).toMatchObject([{ pitch: 61, start: 0, duration: 240 }]);
  expect(session.get().undo.map((s) => s.label)).toEqual(['Cut notes', 'Paste notes']);
});

test('notes keep their length in time between bars and seconds', () => {
  const p = edit(loop(), {
    op: 'clip.add',
    id: 'sfx',
    trackId: 'bass',
    start: 3840 * 8,
    timeBase: 'seconds',
    duration: 2,
  });
  const { view, clip, board } = setup(p, 'lead-1', 'lead');
  view.set({ noteIds: ['n0', 'n1'] });
  board.copy();
  view.set({ clipId: 'sfx' });
  board.paste();
  // 120 BPM: a quarter note is 0.5 s
  expect(clip('sfx').notes).toMatchObject([
    { start: 0, duration: 0.125 },
    { start: 0.25, duration: 0.125 },
  ]);
});

test('a cut clip comes back with its rules, removed steps and the same notes', () => {
  const p = edit(
    loop(),
    { op: 'pattern.add', id: 'rule', clipId: 'lead-1', density: 1, seed: 7 },
    { op: 'humanize.add', clipId: 'lead-1' },
    { op: 'note.remove', clipId: 'lead-1', noteIds: ['step-2'] },
  );
  const { session, view, clip, board } = setup(p, 'lead-1', 'lead');
  const before = resolveClipNotes(p, clip('lead-1'));
  board.cut();
  expect(clip('lead-1')).toBeUndefined();
  view.set({ cursor: 3840 * 4 });
  board.paste();
  const pasted = clip(view.get().clipId!);
  expect(pasted).toMatchObject({ trackId: 'lead', start: 3840 * 4 });
  const after = session.get().project;
  expect(clipGenerators(after, pasted.id).pattern).toMatchObject({ excluded: [2], seed: 7 });
  const pitches = (notes: readonly { pitch: number }[]) => notes.map((n) => n.pitch);
  expect(pitches(resolveClipNotes(after, pasted))).toEqual(pitches(before));

  // a second copy next to the first gets its own rules and a free place
  board.paste();
  const second = clip(view.get().clipId!);
  expect(second.id).not.toBe(pasted.id);
  expect(second.start).toBe(pasted.start + pasted.duration);
  expect(session.get().project.generators).toHaveLength(4);
});
