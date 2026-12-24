import type { Project } from '../project/schema.ts';

/** A project as kept by the app itself. `stamp` changes with every write. */
export type StoredProject = { project: Project; savedAt: number; stamp: string };
export type StoredEntry = { id: string; name: string; savedAt: number };

/** Everything the editor needs from its host. A desktop shell implements this with real files. */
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
  /** asks the person for a file; null when they choose none */
  openText: (accept: string) => Promise<{ name: string; text: string } | null>;
  saveFile: (name: string, data: Uint8Array<ArrayBuffer> | string, type: string) => Promise<void>;
};
