/** One reason a project or an edit cannot be accepted, readable by people and by agents. */
export type Problem = {
  code:
    | 'invalid-json'
    | 'unsupported-version'
    | 'invalid-shape'
    | 'invalid-argument'
    | 'out-of-range'
    | 'unknown-op'
    | 'unknown-id'
    | 'duplicate-id'
    | 'conflict'
    | 'stale-revision';
  message: string;
  /** where in the document or the batch, e.g. `clips.0.notes.3.pitch` */
  path?: string;
  /** the id the problem is about */
  targetId?: string;
  /** the command in a batch */
  index?: number;
  op?: string;
};

export type Result<T> = { ok: true; value: T } | { ok: false; problems: Problem[] };
