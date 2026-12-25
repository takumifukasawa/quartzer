import { produce } from 'immer';
import { z } from 'zod';
import { hashKeys } from '../procedural/random.ts';
import type { Problem, Result } from '../project/problems.ts';
import type { Project } from '../project/schema.ts';
import { validateProject, zodProblems } from '../project/validate.ts';
import { automationCommands } from './automation-commands.ts';
import { beatCommands } from './beat-commands.ts';
import { clipCommands } from './clip-commands.ts';
import { type CommandContext, type CommandDef, CommandError } from './define.ts';
import { deviceCommands } from './device-commands.ts';
import { generatorCommands } from './generator-commands.ts';
import { projectCommands } from './project-commands.ts';
import { layerCommands } from './layer-commands.ts';
import { sampleCommands } from './sample-commands.ts';
import { trackCommands } from './track-commands.ts';

/** Every edit there is. The editor, the CLI and edit files use this one table. */
export const COMMANDS = {
  ...projectCommands,
  ...trackCommands,
  ...clipCommands,
  ...deviceCommands,
  ...sampleCommands,
  ...layerCommands,
  ...automationCommands,
  ...generatorCommands,
  ...beatCommands,
};
export type Op = keyof typeof COMMANDS;
export type Command = {
  [K in Op]: { op: K } & z.input<(typeof COMMANDS)[K]['args']>;
}[Op];

export type EditBatch = { expectedRevision: number; label?: string; commands: Command[] };

/** The outer shape of an edit file; each command is checked against its own schema. */
export const zEditBatch = z.strictObject({
  expectedRevision: z
    .number()
    .int()
    .min(0)
    .describe('The revision the edits were written for; another revision is refused'),
  label: z.string().trim().min(1).max(120).optional().describe('Name of the undo step'),
  commands: z
    .array(z.looseObject({ op: z.string() }))
    .min(1)
    .max(10000),
});

export type Applied = { project: Project; createdIds: string[]; label: string };

function idSource(project: Project, created: string[]): CommandContext {
  let n = 0;
  return {
    newId: (prefix, given) => {
      const id =
        given ??
        `${prefix}_${hashKeys(project.id, project.revision, n++).toString(36)}${n.toString(36)}`;
      created.push(id);
      return id;
    },
  };
}

/**
 * Applies a batch: everything or nothing. The input is never changed. On success the revision goes
 * up by one; on failure each problem names the command, the target and the reason.
 */
export function applyBatch(project: Project, input: unknown): Result<Applied> {
  const shape = zEditBatch.safeParse(input);
  if (!shape.success) return { ok: false, problems: zodProblems(shape.error, 'invalid-argument') };
  const batch = shape.data;
  if (batch.expectedRevision !== project.revision)
    return {
      ok: false,
      problems: [
        {
          code: 'stale-revision',
          path: 'expectedRevision',
          message: `the edits are for revision ${batch.expectedRevision}, the project is at ${project.revision}`,
        },
      ],
    };

  const problems: Problem[] = [];
  const parsed: { op: string; def: CommandDef; args: Record<string, unknown> }[] = [];
  batch.commands.forEach(({ op, ...rest }, index) => {
    if (!Object.hasOwn(COMMANDS, op)) {
      problems.push({ code: 'unknown-op', index, op, message: `there is no command "${op}"` });
      return;
    }
    const def = COMMANDS[op as Op] as unknown as CommandDef;
    const args = def.args.safeParse(rest);
    if (args.success) parsed.push({ op, def, args: args.data });
    else
      for (const p of zodProblems(args.error, 'invalid-argument'))
        problems.push({ ...p, index, op });
  });
  if (problems.length) return { ok: false, problems };

  const createdIds: string[] = [];
  const ctx = idSource(project, createdIds);
  let next = project;
  for (const [index, { op, def, args }] of parsed.entries()) {
    try {
      next = produce(next, (draft) => {
        def.apply(draft, args, ctx);
      });
    } catch (e) {
      if (!(e instanceof CommandError)) throw e;
      const { code, message, targetId } = e;
      return {
        ok: false,
        problems: [{ code, message, index, op, ...(targetId ? { targetId } : {}) }],
      };
    }
  }
  const checked = validateProject(next);
  if (!checked.ok) return { ok: false, problems: checked.problems };
  const label =
    batch.label ??
    parsed
      .map((c) => c.op)
      .slice(0, 3)
      .join(', ');
  return {
    ok: true,
    value: {
      // keep `next`, not the validator's copy: unchanged parts stay the same objects
      project: { ...next, revision: project.revision + 1 },
      createdIds,
      label,
    },
  };
}
