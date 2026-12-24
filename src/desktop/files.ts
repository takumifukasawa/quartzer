import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { DiskFile, ProjectFiles } from '../platform/types.ts';

export type FileStore = Pick<
  ProjectFiles,
  'read' | 'write' | 'watch' | 'onChange' | 'remember' | 'recall'
> & {
  /** the person chose this path: it may be read and written from now on */
  grant: (path: string) => void;
  /** writes whatever the file holds now */
  replace: (path: string, text: string) => Promise<void>;
};

const isMissing = (e: unknown): boolean => (e as NodeJS.ErrnoException).code === 'ENOENT';
const readOrNull = (path: string): Promise<string | null> =>
  readFile(path, 'utf8').catch((e: unknown) => {
    if (isMissing(e)) return null;
    throw e;
  });

/** differs whenever the file was written or replaced */
const mark = (path: string): Promise<string> =>
  stat(path, { bigint: true }).then(
    (s) => `${s.ino} ${s.size} ${s.mtimeNs}`,
    () => 'gone',
  );

/** Reaches the disk through a second file, so a reader never sees half of the text. */
async function writeWhole(path: string, text: string): Promise<void> {
  const target = await realpath(path).catch(() => path);
  const mode = await stat(target).then(
    (s) => s.mode,
    () => undefined,
  );
  const temporary = join(dirname(target), `.${basename(target)}.${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, text, mode === undefined ? {} : { mode });
    await rename(temporary, target);
  } catch (e) {
    await rm(temporary, { force: true });
    throw e;
  }
}

/** `linksDir` keeps which project belongs to which file, between starts. */
export function createFileStore(linksDir: string, every = 500): FileStore {
  const granted = new Set<string>();
  const listeners = new Set<(path: string, text: string | null) => void>();
  let following: { path: string; seen: string } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const allowed = (path: string) => {
    if (!granted.has(path)) throw new Error(`Not a file chosen in this app: ${path}`);
  };
  // an id comes out of a file, so it is not used as a file name
  const linkFile = (projectId: string) =>
    join(linksDir, `${createHash('sha256').update(projectId).digest('hex')}.json`);

  return {
    grant: (path) => void granted.add(path),
    replace: writeWhole,
    read: async (path) => {
      allowed(path);
      return readOrNull(path);
    },
    write: async (path, text, expected) => {
      allowed(path);
      const now = await readOrNull(path);
      if (now !== null && now !== expected) return { ok: false, text: now };
      await writeWhole(path, text);
      return { ok: true };
    },
    watch: async (path) => {
      clearTimeout(timer);
      following = null;
      if (path === null) return;
      allowed(path);
      // one look at the times of one file, instead of system notices: the same on every kind of drive
      const own = { path, seen: await mark(path) };
      following = own;
      const look = async () => {
        const now = await mark(path);
        if (following !== own) return;
        if (now !== own.seen) {
          const text = await readOrNull(path).catch(() => undefined);
          if (following !== own) return;
          // a failed read is tried again at the next look
          if (text !== undefined) {
            own.seen = now;
            for (const l of listeners) l(path, text);
          }
        }
        timer = setTimeout(() => void look(), every);
      };
      timer = setTimeout(() => void look(), every);
    },
    onChange: (listener) => void listeners.add(listener),
    remember: async (projectId, file) => {
      if (!file) return rm(linkFile(projectId), { force: true });
      allowed(file.path);
      await mkdir(linksDir, { recursive: true });
      await writeWhole(linkFile(projectId), JSON.stringify(file));
    },
    recall: async (projectId) => {
      const text = await readOrNull(linkFile(projectId));
      if (text === null) return null;
      const file = JSON.parse(text) as DiskFile;
      granted.add(file.path);
      return file;
    },
  };
}
