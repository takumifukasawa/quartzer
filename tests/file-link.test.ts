import { expect, test } from 'vitest';
import { createProject } from '../src/commands/templates.ts';
import { createFileLink } from '../src/editor/store/file-link.ts';
import { createSession } from '../src/editor/store/session.ts';
import type { DiskFile, ProjectFiles } from '../src/platform/types.ts';
import type { Project } from '../src/project/schema.ts';
import { parseProject, serializeProject } from '../src/project/validate.ts';

const PATH = '/a.json';
/** one file on a disk that the test writes to like another program */
async function setup() {
  const project = createProject('one-shot', 'p', 1);
  let disk: string | null = serializeProject(project);
  let kept: DiskFile | null = null;
  const files: ProjectFiles = {
    choose: async () => null,
    saveAs: async (_, text) => {
      disk = text;
      return PATH;
    },
    read: async () => disk,
    write: async (_, text, expected) => {
      if (disk !== null && disk !== expected) return { ok: false, text: disk };
      disk = text;
      return { ok: true };
    },
    watch: async () => {},
    onChange: () => {},
    remember: async (_, file) => {
      kept = file;
    },
    recall: async () => kept,
  };
  const session = createSession(project);
  const link = createFileLink(session, files);
  await link.attach({ path: PATH, text: disk });
  return {
    session,
    link,
    files,
    disk: () => {
      const parsed = parseProject(disk ?? '');
      return parsed.ok ? parsed.value : null;
    },
    /** another program changes the file */
    outside: async (text: string | null) => {
      disk = text;
      await link.check();
    },
  };
}
const gain = (p: Project | null) => p?.master.gain;
const louder = (p: Project, by: number): string =>
  serializeProject({ ...p, revision: p.revision + 1, master: { ...p.master, gain: by } });

test('an outside change is taken over when nothing is unsaved, as one undo step', async () => {
  const { session, link, outside } = await setup();
  await outside(louder(session.get().project, -5));
  expect(gain(session.get().project)).toBe(-5);
  expect(link.get()).toMatchObject({ edited: false, conflict: null });
  session.undo();
  expect(gain(session.get().project)).toBe(0);
  expect(link.get().edited).toBe(true);
});

test('unsaved changes are never replaced without an answer', async () => {
  const { session, link, disk, outside } = await setup();
  const before = session.get().project;
  session.run('Mine', [{ op: 'master.set', gain: -1 }]);
  await outside(louder(before, -5));
  expect(gain(session.get().project)).toBe(-1);
  expect(link.get().conflict?.project?.master.gain).toBe(-5);

  link.useFile();
  await link.check();
  expect(gain(session.get().project)).toBe(-5);
  expect(link.get()).toMatchObject({ edited: false, conflict: null });
  session.undo();
  expect(gain(session.get().project)).toBe(-1);
  await link.save('a');
  expect(gain(disk())).toBe(-1);
});

test('keeping mine: the next save wins, under a revision that is not used twice', async () => {
  const { session, link, disk, outside } = await setup();
  const before = session.get().project;
  session.run('Mine', [{ op: 'master.set', gain: -1 }]);
  await outside(louder(before, -5));
  link.keepMine();
  await link.check();
  expect(link.get()).toMatchObject({ edited: true, conflict: null });
  expect(session.get().project.revision).toBe(before.revision + 2);
  expect(gain(disk())).toBe(-5);
  await link.save('a');
  expect(gain(disk())).toBe(-1);
  expect(link.get().edited).toBe(false);
});

test('a save meets a change nobody noticed yet', async () => {
  const { session, link, disk, files } = await setup();
  const before = session.get().project;
  session.run('Mine', [{ op: 'master.set', gain: -1 }]);
  await files.write(PATH, louder(before, -5), serializeProject(before));
  await link.save('a');
  expect(gain(disk())).toBe(-5);
  expect(link.get().conflict).not.toBeNull();
});

test('a broken or missing file leaves the project alone; a missing one is written again', async () => {
  const { session, link, disk, outside } = await setup();
  const before = session.get().project;
  await outside('{ "half":');
  expect(link.get().trouble).toBe('unreadable');
  expect(session.get().project).toBe(before);
  await link.save('a');
  expect(link.get().conflict).toMatchObject({ project: null });
  link.cancel();
  await outside(null);
  expect(link.get().trouble).toBe('missing');
  await link.save('a');
  expect(disk()).toEqual(before);
  expect(link.get().trouble).toBeNull();
});

test('after a restart the working copy is compared with the file it came from', async () => {
  const { session, files, outside } = await setup();
  const before = session.get().project;
  await outside(louder(before, -5));
  // the program starts again with what it kept: once unedited, once edited
  await files.remember('p', { path: PATH, text: serializeProject(before) });
  const again = createSession(before);
  const link = createFileLink(again, files);
  await link.restore();
  expect(gain(again.get().project)).toBe(-5);

  await files.remember('p', { path: PATH, text: serializeProject(before) });
  const edited = createSession({ ...before, revision: 9, name: 'Mine' });
  const second = createFileLink(edited, files);
  await second.restore();
  expect(edited.get().project.name).toBe('Mine');
  expect(second.get().conflict).not.toBeNull();
});

test('a saved project counts as unedited whatever the order of its keys', async () => {
  const { session, link, outside } = await setup();
  const clipId = session.get().project.clips[0]!.id;
  const note = { velocity: 90, pitch: 60, duration: 0.1, start: 0 };
  session.run('Add note', [{ op: 'note.add', clipId, ...note }]);
  await link.save('a');
  expect(link.get().edited).toBe(false);
  await outside(louder(session.get().project, -5));
  expect(gain(session.get().project)).toBe(-5);
});

test('a change between opening or saving a file and following it is not lost', async () => {
  const { session, link, files } = await setup();
  const before = session.get().project;
  let late: string | null = null;
  files.watch = async () => {
    // another program is faster than the first look at the file
    if (late !== null) await files.write(PATH, late, (await files.read(PATH)) ?? '');
    late = null;
  };
  late = louder(before, -5);
  await link.attach({ path: PATH, text: serializeProject(before) });
  expect(gain(session.get().project)).toBe(-5);
  late = louder(session.get().project, -7);
  await link.saveAs('a');
  expect(gain(session.get().project)).toBe(-7);
});

test('a slow save that ends after another project was opened belongs to the first', async () => {
  const { session, link, files } = await setup();
  const remembered: string[] = [];
  files.remember = async (id) => void remembered.push(id);
  const write = files.write;
  let finish = () => {};
  files.write = async (...args) => {
    await new Promise<void>((r) => (finish = r));
    return write(...args);
  };
  const saving = link.save('a.json');
  await new Promise((r) => setImmediate(r));
  session.replace(createProject('one-shot', 'second', 1));
  const attached = link.attach(null);
  finish();
  await Promise.all([saving, attached]);
  expect(remembered).toEqual(['p']);
  expect(link.get().path).toBeNull();
});
