import { expect, test } from 'vitest';
import { editNotes, lockNotes } from '../src/editor/bottom/note-edits.ts';
import { createAutosave } from '../src/editor/store/autosave.ts';
import { createSession } from '../src/editor/store/session.ts';
import type { Platform, StoredProject } from '../src/platform/types.ts';
import { resolveClipNotes } from '../src/procedural/resolve.ts';
import type { Project } from '../src/project/schema.ts';
import { edit, project } from './helpers.ts';

const gain = (value: number) => [{ op: 'track.update' as const, trackId: 'sfx', gain: value }];

test('a drag is heard but not in the history; releasing it is one step', () => {
  const s = createSession(project('one-shot'));
  const before = s.get().project;
  for (const v of [-1, -2, -3]) s.preview(gain(v));
  expect(s.current().tracks[0]?.gain).toBe(-3);
  expect(s.get().project).toBe(before);
  expect(s.run('Volume', gain(-3))).toBe(true);
  expect(s.get().undo).toHaveLength(1);
  s.undo();
  expect(s.current().tracks[0]?.gain).toBe(0);
  // the content is older, the revision is not: edits written before the undo are refused
  expect(s.get().project.revision).toBe(before.revision + 2);
  s.redo();
  expect(s.current().tracks[0]?.gain).toBe(-3);
});

test('a refused edit changes nothing and says why', () => {
  const s = createSession(project('one-shot'));
  const before = s.get().project;
  expect(s.run('Bad', [...gain(-3), { op: 'track.remove', trackId: 'ghost' }])).toBe(false);
  expect(s.get().project).toBe(before);
  expect(s.get().problems[0]?.message).toContain('ghost');
  const stale = s.applyFile({ expectedRevision: before.revision + 1, commands: gain(-3) });
  expect(stale.ok).toBe(false);
  expect(s.get().undo).toHaveLength(0);
});

/** one stored project, as two tabs would share it */
function shared() {
  let stored: StoredProject | null = null;
  let writes = 0;
  const save: Platform['save'] = async (p, expected) => {
    if ((stored?.stamp ?? null) !== expected) return { ok: false, other: stored as StoredProject };
    stored = { project: p, savedAt: 0, stamp: String(++writes) };
    return { ok: true, stamp: stored.stamp };
  };
  return { platform: { save } as Platform, read: () => stored };
}
const tab = (p: Project, platform: Platform, stamp: string | null) => {
  const session = createSession(p);
  const autosave = createAutosave(session, platform, 0);
  autosave.opened({ stamp, stored: stamp !== null, fileRevision: null });
  return { session, autosave };
};

test('a second tab does not overwrite the first; the person decides', async () => {
  const { platform, read } = shared();
  const p = project('one-shot');
  const a = tab(p, platform, null);
  await a.autosave.flush();
  const b = tab(p, platform, read()?.stamp ?? null);
  b.session.run('Volume', gain(-9));
  await b.autosave.flush();
  a.session.run('Volume', gain(-1));
  await a.autosave.flush();
  expect(a.autosave.get().status).toBe('conflict');
  expect(read()?.project.tracks[0]?.gain).toBe(-9);
  a.autosave.overwrite();
  await a.autosave.flush();
  expect(a.autosave.get().status).toBe('saved');
  expect(read()?.project.tracks[0]?.gain).toBe(-1);
});

test('a failed save is reported and tried again with the next change', async () => {
  const { platform, read } = shared();
  let broken = true;
  const flaky = {
    save: (...args: Parameters<Platform['save']>) =>
      broken ? Promise.reject(new Error('disk full')) : platform.save(...args),
  } as Platform;
  const { session, autosave } = tab(project('one-shot'), flaky, null);
  await autosave.flush();
  expect(autosave.get()).toMatchObject({ status: 'failed', error: 'disk full' });
  broken = false;
  session.run('Volume', gain(-4));
  await autosave.flush();
  expect(autosave.get().status).toBe('saved');
  expect(read()?.project.tracks[0]?.gain).toBe(-4);
});

test('moving a generated note stores and locks it; unlocking gives it back to the rule', () => {
  let p = edit(project('loop'), { op: 'pattern.add', clipId: 'lead-1', seed: 5 });
  const clip = () => p.clips.find((c) => c.id === 'lead-1')!;
  const shown = () => resolveClipNotes(p, clip());
  const original = shown();
  const note = original[2]!;
  p = edit(p, ...editNotes(p, clip(), [note], (n) => ({ pitch: n.pitch + 1 })));
  expect(clip().notes).toEqual([{ ...note, pitch: note.pitch + 1, locked: true }]);
  expect(shown()).toHaveLength(original.length);
  // no change, no command
  expect(editNotes(p, clip(), [note], (n) => ({ pitch: n.pitch }))).toEqual([]);
  const moved = shown().filter((n) => n.id === note.id);
  p = edit(p, ...lockNotes(clip(), moved, false, () => true));
  expect(shown()).toEqual(original);
});
