import type { DiskFile, ProjectFiles } from '../../platform/types.ts';
import type { Problem } from '../../project/problems.ts';
import type { Project } from '../../project/schema.ts';
import { parseProject, serializeProject } from '../../project/validate.ts';
import type { Session } from './session.ts';

export type LinkState = {
  path: string | null;
  /** the project has changes the file does not */
  edited: boolean;
  /** what is wrong with the file on disk */
  trouble: 'missing' | 'unreadable' | null;
  /** the file and the project both changed; `project` is null when the file holds no project */
  conflict: { text: string; project: Project | null; problems: readonly Problem[] } | null;
  error: string | null;
};

export type FileLink = {
  get: () => LinkState;
  subscribe: (listener: () => void) => () => void;
  /** the session now holds the project of this file, or of none */
  attach: (file: DiskFile | null) => Promise<void>;
  /** the session now holds a working copy: finds its file again and what happened to it */
  restore: () => Promise<void>;
  /** saves to the file, or asks for one */
  save: (suggestedName: string) => Promise<void>;
  saveAs: (suggestedName: string) => Promise<void>;
  /** settles a conflict */
  useFile: () => void;
  keepMine: () => void;
  cancel: () => void;
  /** looks at the disk now */
  check: () => Promise<void>;
};

const NONE: LinkState = { path: null, edited: false, trouble: null, conflict: null, error: null };
/** the same project always gives the same text, whatever order its keys were made in */
const canonical = (text: string): string | null => {
  const parsed = parseProject(text);
  return parsed.ok ? serializeProject(parsed.value) : null;
};

export const sameProject = (a: Project, b: Project): boolean =>
  canonical(serializeProject(a)) === canonical(serializeProject(b));

/**
 * Keeps the open project and its file together. `base` is what the file held when both were last
 * the same: the file changed when it differs from `base`, the project is edited when it does.
 */
export function createFileLink(session: Session, files: ProjectFiles): FileLink {
  let state = NONE;
  let base = '';
  let clean: string | null = null;
  let compared: Project | null = null;
  const listeners = new Set<() => void>();
  const set = (next: Partial<LinkState>) => {
    state = { ...state, ...next };
    for (const l of [...listeners]) l();
  };

  const compare = () => {
    const { project } = session.get();
    if (state.path === null || project === compared) return;
    compared = project;
    const edited = canonical(serializeProject(project)) !== clean;
    if (edited !== state.edited) set({ edited });
  };
  session.subscribe(compare);

  /** the project and the file are the same, or the person chose to go on from `text` */
  const settle = async (path: string, text: string, id = session.get().project.id) => {
    // another project was opened while this one was being written
    if (id !== session.get().project.id) return files.remember(id, { path, text });
    base = text;
    clean = canonical(text);
    compared = null;
    set({ path, trouble: null, conflict: null, error: null });
    compare();
    await files.remember(id, { path, text });
  };

  const meet = async (path: string, text: string | null) => {
    if (path !== state.path) return;
    if (text === null) return set({ trouble: 'missing', conflict: null });
    if (text === base) return set({ trouble: null, conflict: null });
    const parsed = parseProject(text);
    if (!parsed.ok) return set({ trouble: 'unreadable', conflict: null });
    if (sameProject(parsed.value, session.get().project)) return settle(path, text);
    if (state.edited)
      return set({ trouble: null, conflict: { text, project: parsed.value, problems: [] } });
    session.adopt('Reload from file', parsed.value);
    await settle(path, text);
  };

  // one thing at a time: the notice of our own write must not overtake the write
  let queue: Promise<void> = Promise.resolve();
  const inTurn = (run: () => Promise<void> | void): Promise<void> => {
    queue = queue
      .then(run)
      .catch((e: unknown) => set({ error: e instanceof Error ? e.message : String(e) }));
    return queue;
  };
  const check = async () => {
    const { path } = state;
    if (path !== null) await meet(path, await files.read(path));
  };
  files.onChange((path) => void inTurn(() => (path === state.path ? check() : undefined)));

  const follow = async (file: DiskFile) => {
    await settle(file.path, file.text);
    await files.watch(file.path);
    // the file may have changed before the watch began
    await check();
  };
  const saveAs = async (name: string) => {
    const { project } = session.get();
    const text = serializeProject(project);
    const path = await files.saveAs(name, text);
    if (path === null) return;
    if (session.get().project.id === project.id) await follow({ path, text });
    else await settle(path, text, project.id);
  };
  const save = async (name: string) => {
    const { path } = state;
    if (path === null) return saveAs(name);
    const { project } = session.get();
    const text = serializeProject(project);
    const result = await files.write(path, text, base);
    if (result.ok) return settle(path, text, project.id);
    if (session.get().project.id !== project.id) return;
    const parsed = parseProject(result.text);
    if (parsed.ok) await meet(path, result.text);
    else set({ conflict: { text: result.text, project: null, problems: parsed.problems } });
    // the file had not changed the project after all, or its changes were taken over
  };

  return {
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    attach: (file) =>
      inTurn(async () => {
        if (file) return follow(file);
        state = NONE;
        set({});
        await files.watch(null);
      }),
    restore: () =>
      inTurn(async () => {
        state = NONE;
        set({});
        const file = await files.recall(session.get().project.id);
        if (!file) return files.watch(null);
        await follow(file);
      }),
    save: (name) => inTurn(() => save(name)),
    saveAs: (name) => inTurn(() => saveAs(name)),
    useFile: () =>
      void inTurn(async () => {
        const { conflict, path } = state;
        if (!conflict?.project || path === null) return;
        session.adopt('Reload from file', conflict.project);
        await settle(path, conflict.text);
      }),
    keepMine: () =>
      void inTurn(async () => {
        const { conflict, path } = state;
        if (!conflict || path === null) return;
        // edits written for the state in the file must not fit this one
        if (conflict.project) session.raiseRevision(conflict.project.revision);
        await settle(path, conflict.text);
      }),
    cancel: () => set({ conflict: null }),
    check: () => inTurn(check),
  };
}
