import { chmod, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { createFileStore } from '../src/desktop/files.ts';

const folder = () => mkdtemp(join(tmpdir(), 'quartzer-files-'));

test('only chosen paths can be touched', async () => {
  const dir = await folder();
  const path = join(dir, 'a.json');
  await writeFile(path, 'x');
  const store = createFileStore(join(dir, 'links'));
  await expect(store.read(path)).rejects.toThrow('Not a file chosen');
  await expect(store.write(path, 'y', 'x')).rejects.toThrow('Not a file chosen');
  await expect(store.watch(path)).rejects.toThrow('Not a file chosen');
  await expect(store.remember('id', { path, text: 'x' })).rejects.toThrow('Not a file chosen');
  expect(await readFile(path, 'utf8')).toBe('x');
});

test('a write is refused when the file changed, and leaves nothing behind', async () => {
  const dir = await folder();
  const path = join(dir, 'a.json');
  const link = join(dir, 'link.json');
  await writeFile(path, 'one');
  await chmod(path, 0o640);
  await symlink(path, link);
  const store = createFileStore(join(dir, 'links'));
  store.grant(link);
  expect(await store.write(link, 'two', 'other')).toEqual({ ok: false, text: 'one' });
  expect(await store.write(link, 'two', 'one')).toEqual({ ok: true });
  expect(await readFile(path, 'utf8')).toBe('two');
  expect((await stat(path)).mode & 0o777).toBe(0o640);
  expect((await readdir(dir)).sort()).toEqual(['a.json', 'link.json']);
  await rm(path);
  expect(await store.read(link)).toBeNull();
});

test('a change by another program is noticed, also when it replaces the file', async () => {
  const dir = await folder();
  const path = join(dir, 'a.json');
  await writeFile(path, 'one');
  const store = createFileStore(join(dir, 'links'), 20);
  store.grant(path);
  const seen: (string | null)[] = [];
  store.onChange((_, text) => seen.push(text));
  await store.watch(path);
  await store.replace(path, 'two');
  await vi.waitFor(() => expect(seen.at(-1)).toBe('two'), 5000);
  await rm(path);
  await vi.waitFor(() => expect(seen.at(-1)).toBeNull(), 5000);
  await store.watch(null);
});

test('the file of a project is found again after a restart, whatever its id is', async () => {
  const dir = await folder();
  const path = join(dir, 'a.json');
  await writeFile(path, 'x');
  const id = '../../escape';
  const first = createFileStore(join(dir, 'links'));
  first.grant(path);
  await first.remember(id, { path, text: 'x' });
  const second = createFileStore(join(dir, 'links'));
  expect(await second.recall(id)).toEqual({ path, text: 'x' });
  expect(await second.read(path)).toBe('x');
  expect(await second.recall('unknown')).toBeNull();
  expect((await readdir(dir)).sort()).toEqual(['a.json', 'links']);
});

test('a change whose first read fails is read again', async () => {
  const dir = await folder();
  const path = join(dir, 'a.json');
  await writeFile(path, 'one');
  const store = createFileStore(join(dir, 'links'), 20);
  store.grant(path);
  const seen: (string | null)[] = [];
  store.onChange((_, text) => seen.push(text));
  await store.watch(path);
  await writeFile(path, 'two');
  await chmod(path, 0);
  await new Promise((done) => setTimeout(done, 150));
  expect(seen).toEqual([]);
  // the mark holds no permissions: only a second try can notice that it is readable now
  await chmod(path, 0o600);
  await vi.waitFor(() => expect(seen).toEqual(['two']), 2000);
  await store.watch(null);
});
