import type { Platform, SoundData, StoredProject, StoredSound } from './types.ts';

const DB = 'quartzer';
const PROJECTS = 'projects';
const META = 'meta';
/** sounds share a store with other small things: a new one would wait for every other tab to close */
const SOUND = 'sound/';
const SOUND_DATA = 'sound-data/';

const done = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('Storage failed'));
  });

/** everything is written, or nothing is: a full disk shows only here */
const completed = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Storage failed'));
  });

function open(): Promise<IDBDatabase> {
  const request = indexedDB.open(DB, 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore(PROJECTS);
    request.result.createObjectStore(META);
  };
  return done(request);
}

/** asks the person for a file; null when they choose none */
const choose = (accept: string): Promise<File | null> =>
  new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.oncancel = () => resolve(null);
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });

/** IndexedDB, file inputs and downloads. */
export function createBrowserPlatform(): Platform {
  let db: Promise<IDBDatabase> | null = null;
  const database = () => {
    db ??= open().catch((e: unknown) => {
      db = null;
      throw e;
    });
    return db;
  };
  const load = async (id: string): Promise<StoredProject | null> => {
    const tx = (await database()).transaction(PROJECTS);
    return ((await done(tx.objectStore(PROJECTS).get(id))) as StoredProject | undefined) ?? null;
  };
  return {
    load,
    loadLast: async () => {
      const tx = (await database()).transaction(META);
      const id = (await done(tx.objectStore(META).get('last'))) as string | undefined;
      return id ? load(id) : null;
    },
    list: async () => {
      const tx = (await database()).transaction(PROJECTS);
      const all = (await done(tx.objectStore(PROJECTS).getAll())) as StoredProject[];
      return all
        .map(({ project, savedAt }) => ({ id: project.id, name: project.name, savedAt }))
        .sort((a, b) => b.savedAt - a.savedAt);
    },
    save: async (project, expected) => {
      const tx = (await database()).transaction([PROJECTS, META], 'readwrite');
      const store = tx.objectStore(PROJECTS);
      const finished = completed(tx);
      const other = (await done(store.get(project.id))) as StoredProject | undefined;
      if (other && other.stamp !== expected) return { ok: false, other };
      const stamp = crypto.randomUUID();
      store.put({ project, savedAt: Date.now(), stamp } satisfies StoredProject, project.id);
      tx.objectStore(META).put(project.id, 'last');
      await finished;
      return { ok: true, stamp };
    },
    sounds: {
      list: async () => {
        const tx = (await database()).transaction(META);
        const range = IDBKeyRange.bound(SOUND, `${SOUND}\uffff`);
        return (await done(tx.objectStore(META).getAll(range))) as StoredSound[];
      },
      data: async (id) => {
        const tx = (await database()).transaction(META);
        const data = await done(tx.objectStore(META).get(SOUND_DATA + id));
        return (data as SoundData | undefined) ?? {};
      },
      put: async (sound, data) => {
        const tx = (await database()).transaction(META, 'readwrite');
        const finished = completed(tx);
        tx.objectStore(META).put(sound, SOUND + sound.id);
        tx.objectStore(META).put(data, SOUND_DATA + sound.id);
        await finished;
      },
      remove: async (id) => {
        const tx = (await database()).transaction(META, 'readwrite');
        const finished = completed(tx);
        tx.objectStore(META).delete(SOUND + id);
        tx.objectStore(META).delete(SOUND_DATA + id);
        await finished;
      },
    },
    openText: async (accept) => {
      const file = await choose(accept);
      return file && { name: file.name, text: await file.text() };
    },
    openBytes: async (accept) => {
      const file = await choose(accept);
      return file && { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
    },
    saveFile: async (name, data, type) => {
      const url = URL.createObjectURL(new Blob([data], { type }));
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
  };
}
