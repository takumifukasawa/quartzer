import type { DeviceType, ParamValue } from '../project/params.ts';
import type { Project, Sample } from '../project/schema.ts';

/** A project as kept by the app itself. `stamp` changes with every write. */
export type StoredProject = { project: Project; savedAt: number; stamp: string };
export type StoredEntry = { id: string; name: string; savedAt: number };

/** Settings of an instrument that the person keeps for all projects. */
export type StoredSound = {
  id: string;
  name: string;
  type: DeviceType;
  params: Record<string, ParamValue>;
  savedAt: number;
  /** its recorded sounds by slot (`main` or a drum); older ones do not say whether they had any */
  files?: Record<string, SoundFile>;
};
/** A recorded sound without its data; `hash` tells whether two are the same. */
export type SoundFile = Omit<Sample, 'id' | 'data'> & { hash: string };
/** base64 by slot */
export type SoundData = Record<string, string>;

/** A project file on disk. `text` is exactly what it holds. */
export type DiskFile = { path: string; text: string };

/** Project files by path. Only paths the person chose in a file dialog can be read or written. */
export type ProjectFiles = {
  /** asks for a file; null when they choose none */
  choose: () => Promise<DiskFile | null>;
  /** asks where to save and writes there; null when they choose nothing */
  saveAs: (name: string, text: string) => Promise<string | null>;
  /** null when the file is gone */
  read: (path: string) => Promise<string | null>;
  /** Writes unless the file holds something other than `expected`; then that comes back. */
  write: (
    path: string,
    text: string,
    expected: string,
  ) => Promise<{ ok: true } | { ok: false; text: string }>;
  /** follows one file at a time; null follows none */
  watch: (path: string | null) => Promise<void>;
  onChange: (listener: (path: string, text: string | null) => void) => void;
  /** the file a project belongs to and what it held when both were last the same */
  remember: (projectId: string, file: DiskFile | null) => Promise<void>;
  recall: (projectId: string) => Promise<DiskFile | null>;
};

/** Everything the editor needs from its host. */
export type Platform = {
  /** the project opened last, or null on the first start */
  loadLast: () => Promise<StoredProject | null>;
  load: (id: string) => Promise<StoredProject | null>;
  list: () => Promise<StoredEntry[]>;
  /**
   * Writes the project unless someone else wrote it since `expected` (null: it was never stored).
   * Then nothing is written and the other state comes back.
   */
  save: (
    project: Project,
    expected: string | null,
  ) => Promise<{ ok: true; stamp: string } | { ok: false; other: StoredProject }>;
  sounds: {
    list: () => Promise<StoredSound[]>;
    /** the recorded sounds of one: they can be large, so `list` leaves them out */
    data: (id: string) => Promise<SoundData>;
    /** adds it, or replaces the one with its id */
    put: (sound: StoredSound, data: SoundData) => Promise<void>;
    remove: (id: string) => Promise<void>;
  };
  /** asks the person for a file; null when they choose none */
  openText: (accept: string) => Promise<{ name: string; text: string } | null>;
  openBytes: (accept: string) => Promise<{ name: string; bytes: Uint8Array } | null>;
  saveFile: (name: string, data: Uint8Array<ArrayBuffer> | string, type: string) => Promise<void>;
  /** present where projects are kept in files on disk (the desktop app) */
  files?: ProjectFiles;
};
