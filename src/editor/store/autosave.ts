import type { Platform, StoredProject } from '../../platform/types.ts';
import type { Project } from '../../project/schema.ts';
import type { Session } from './session.ts';

export type SaveState = {
  status: 'saved' | 'saving' | 'conflict' | 'failed';
  error: string | null;
  /** what another tab stored, while `status` is `conflict` */
  other: StoredProject | null;
  /** revision last written to a file by the person, null when never */
  fileRevision: number | null;
};

export type Autosave = {
  get: () => SaveState;
  subscribe: (listener: () => void) => () => void;
  /**
   * The session now holds another project. `stamp` is that of the stored copy it may replace,
   * `stored` whether that copy is the same as the project.
   */
  opened: (o: { stamp: string | null; stored: boolean; fileRevision: number | null }) => void;
  wroteFile: (revision: number) => void;
  /** settles a conflict: this tab's state wins */
  overwrite: () => void;
  /** saves what is pending now */
  flush: () => Promise<void>;
};

/** Writes every confirmed change to the app's own storage a moment after it is made. */
export function createAutosave(session: Session, platform: Platform, delay = 400): Autosave {
  let state: SaveState = { status: 'saved', error: null, other: null, fileRevision: null };
  let stamp: string | null = null;
  let saved: Project | null = session.get().project;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const set = (next: Partial<SaveState>) => {
    state = { ...state, ...next };
    for (const l of [...listeners]) l();
  };

  const write = async () => {
    const { project } = session.get();
    if (project === saved || state.status === 'conflict') return;
    try {
      const result = await platform.save(project, stamp);
      // another project was opened meanwhile: this result is no longer about it
      if (session.get().project.id !== project.id) return;
      if (!result.ok) {
        set({ status: 'conflict', other: result.other });
        return;
      }
      stamp = result.stamp;
      saved = project;
      if (session.get().project === project) set({ status: 'saved', error: null });
    } catch (e) {
      set({ status: 'failed', error: e instanceof Error ? e.message : String(e) });
    }
  };
  const flush = async () => {
    clearTimeout(timer);
    while (running) await running;
    running = write().finally(() => {
      running = null;
    });
    await running;
  };
  const schedule = () => {
    if (session.get().project === saved || state.status === 'conflict') return;
    if (state.status !== 'saving') set({ status: 'saving' });
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), delay);
  };
  session.subscribe(schedule);

  return {
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    opened: ({ stamp: nextStamp, stored, fileRevision }) => {
      clearTimeout(timer);
      stamp = nextStamp;
      set({ status: 'saved', error: null, other: null, fileRevision });
      saved = stored ? session.get().project : null;
      schedule();
    },
    wroteFile: (revision) => set({ fileRevision: revision }),
    overwrite: () => {
      stamp = state.other?.stamp ?? stamp;
      set({ status: 'saving', other: null });
      void flush();
    },
    flush,
  };
}
