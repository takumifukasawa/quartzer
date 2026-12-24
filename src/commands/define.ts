import type { Draft } from 'immer';
import type { z } from 'zod';
import type { Problem } from '../project/problems.ts';
import type { Project } from '../project/schema.ts';

export type ProjectDraft = Draft<Project>;

/** Stops a batch; nothing of it is applied. */
export class CommandError extends Error {
  readonly code: Problem['code'];
  readonly targetId: string | undefined;
  constructor(code: Problem['code'], message: string, targetId?: string) {
    super(message);
    this.code = code;
    this.targetId = targetId;
  }
}

export type CommandContext = {
  /** the given id, or a new one. The same batch on the same revision always gives the same ids. */
  newId: (prefix: string, given?: string) => string;
};

export type CommandDef<S extends z.ZodObject = z.ZodObject> = {
  description: string;
  args: S;
  apply: (draft: ProjectDraft, args: z.infer<S>, ctx: CommandContext) => void;
};

/** Ties the type of `apply`'s arguments to the schema. */
export const command = <S extends z.ZodObject>(def: CommandDef<S>): CommandDef<S> => def;

type Listed = 'tracks' | 'clips' | 'devices' | 'automation' | 'generators' | 'samples';
const NOUN: Record<Listed, string> = {
  tracks: 'track',
  clips: 'clip',
  devices: 'device',
  automation: 'automation lane',
  generators: 'generator',
  samples: 'sample',
};

export function find<K extends Listed>(
  d: ProjectDraft,
  list: K,
  id: string,
): ProjectDraft[K][number] {
  const found = (d[list] as { id: string }[]).find((x) => x.id === id);
  if (!found) throw new CommandError('unknown-id', `${NOUN[list]} "${id}" does not exist`, id);
  return found as ProjectDraft[K][number];
}

/** Removes the items that match, in place. */
export function removeWhere<T>(list: T[], match: (item: T) => boolean): void {
  for (let i = list.length - 1; i >= 0; i--) if (match(list[i] as T)) list.splice(i, 1);
}

/** Copies the given keys, leaving out those that are undefined. */
export function assign<T extends object>(target: T, values: { [K in keyof T]?: T[K] | undefined }) {
  for (const [key, value] of Object.entries(values))
    if (value !== undefined) (target as Record<string, unknown>)[key] = value;
}
