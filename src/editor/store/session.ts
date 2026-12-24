import { applyBatch, type Command, type EditBatch } from '../../commands/batch.ts';
import type { Problem, Result } from '../../project/problems.ts';
import type { Project } from '../../project/schema.ts';

type Step = { label: string; project: Project };
export type SessionState = {
  /** the confirmed project; every change of it is one undo step */
  project: Project;
  /** a change being tried out (a drag, a candidate): heard and seen, not in the history */
  draft: Project | null;
  undo: readonly Step[];
  redo: readonly Step[];
  /** the last refused edit */
  problems: readonly Problem[];
};

export type Session = {
  get: () => SessionState;
  /** what is shown and played */
  current: () => Project;
  subscribe: (listener: () => void) => () => void;
  /** applies commands as one undo step; false when they are refused */
  run: (label: string, commands: readonly Command[]) => boolean;
  /** shows the result of commands on the confirmed project without confirming it */
  preview: (commands: readonly Command[]) => void;
  dropPreview: () => void;
  applyFile: (batch: EditBatch | unknown) => Result<Project>;
  undo: () => void;
  redo: () => void;
  /** the whole project in another state, as one undo step */
  adopt: (label: string, project: Project) => void;
  /** the same content under a revision above the given one */
  raiseRevision: (above: number) => void;
  /** another project: the history starts again */
  replace: (project: Project) => void;
  clearProblems: () => void;
  /** shows why something could not be done */
  refuse: (problems: readonly Problem[]) => void;
  /** called with the project an edit is about to confirm; it may confirm something else first */
  beforeCommit: (listener: (next: Project) => void) => void;
};

const LIMIT = 300;

export function createSession(initial: Project): Session {
  let state: SessionState = { project: initial, draft: null, undo: [], redo: [], problems: [] };
  const listeners = new Set<() => void>();
  const set = (next: Partial<SessionState>) => {
    state = { ...state, ...next };
    for (const l of [...listeners]) l();
  };
  let before: (next: Project) => void = () => {};
  const commit = (label: string, next: Project) => {
    const was = state.project;
    before(next);
    const { revision } = state.project;
    // something else came first: this one is newer
    const project =
      state.project === was || next.revision > revision
        ? next
        : { ...next, revision: revision + 1 };
    set({
      project,
      draft: null,
      undo: [...state.undo, { label, project: state.project }].slice(-LIMIT),
      redo: [],
      problems: [],
    });
  };
  /** older content under a new revision, so edits written for the undone state are refused */
  const travel = (from: 'undo' | 'redo', to: 'undo' | 'redo') => {
    const step = state[from].at(-1);
    if (!step) return;
    set({
      project: { ...step.project, revision: state.project.revision + 1 },
      draft: null,
      [from]: state[from].slice(0, -1),
      [to]: [...state[to], { label: step.label, project: state.project }],
      problems: [],
    });
  };
  const batch = (commands: readonly Command[], label?: string) =>
    applyBatch(state.project, {
      expectedRevision: state.project.revision,
      ...(label ? { label } : {}),
      commands,
    });

  return {
    get: () => state,
    current: () => state.draft ?? state.project,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    run: (label, commands) => {
      if (!commands.length) {
        if (state.draft) set({ draft: null });
        return true;
      }
      const result = batch(commands, label);
      if (result.ok) commit(label, result.value.project);
      else set({ draft: null, problems: result.problems });
      return result.ok;
    },
    preview: (commands) => {
      if (!commands.length) {
        if (state.draft) set({ draft: null });
        return;
      }
      const result = batch(commands);
      // a drag may pass through a state that is refused: keep the last good one
      if (result.ok) set({ draft: result.value.project });
    },
    dropPreview: () => {
      if (state.draft) set({ draft: null });
    },
    applyFile: (input) => {
      const result = applyBatch(state.project, input);
      if (!result.ok) return result;
      commit(result.value.label, result.value.project);
      return { ok: true, value: state.project };
    },
    undo: () => travel('undo', 'redo'),
    redo: () => travel('redo', 'undo'),
    adopt: commit,
    raiseRevision: (above) => {
      const { project } = state;
      if (project.revision <= above) set({ project: { ...project, revision: above + 1 } });
    },
    replace: (project) => set({ project, draft: null, undo: [], redo: [], problems: [] }),
    beforeCommit: (listener) => {
      before = listener;
    },
    clearProblems: () => set({ problems: [] }),
    refuse: (problems) => set({ problems }),
  };
}
