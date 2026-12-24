import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { applyBatch } from '../commands/batch.ts';
import { commandCatalog, projectJsonSchema } from '../commands/catalog.ts';
import { diffProjects } from '../commands/diff.ts';
import { importCommands, type MidiImport, projectToMidi, readMidi } from '../commands/midi-file.ts';
import { SmfError } from '../commands/smf.ts';
import { WavError } from '../commands/wav-file.ts';
import { createProject, type Template, TEMPLATES } from '../commands/templates.ts';
import { hashKeys } from '../procedural/random.ts';
import { resolveEvents } from '../procedural/resolve.ts';
import { variationCandidates } from '../procedural/variation.ts';
import type { Problem } from '../project/problems.ts';
import { withoutSampleData } from '../project/samples.ts';
import type { Project } from '../project/schema.ts';
import { parseProject, serializeProject, validateProject } from '../project/validate.ts';
import { type Args, parseArgs, text, UsageError } from './args.ts';
import { wavCommands } from './wav-import.ts';
import { renderCommand } from './render-command.ts';

export type Io = { out: (text: string) => void; err: (text: string) => void };

const USAGE = `quartzer <command>

  new <file> [--template one-shot|loop|empty] [--name <name>]
  inspect <file> [--full]              summary, or the whole project (without the data of sounds)
  validate <file>
  events <file>                        the notes as they will sound (rules applied)
  candidates <file> <generatorId>      the four candidates of a variation rule
  commands [prefix]                    commands, argument types, units and ranges
  schema                               JSON Schema of a project
  apply <file> <edits.json> [--dry-run] [--out <file>] [--force]
  diff <before> <after>
  render <file> [--out <wav>] [--range project|loop|<s>..<s>] [--clip <id>]
         [--mode loop|one-shot] [--tracks a,b] [--stems] [--rate 48000|44100] [--force]
                                       WAV and levels; without --out only the levels
  wav-import <file> <wav> --out <file> [--track <id> [--piece <sound>]]
         [--at <ticks>] [--name <name>] [--force]
                                       a new track that plays the WAV file, or with --track the
                                       sound of the sampler on that track; --piece (kick,
                                       snare, ...) puts it on a pad of a drum track
  midi-export <file> --out <mid> [--force]
                                       the notes of all tracks (rules applied)
  midi-import <mid> --out <file> [--name <name>] [--force]
                                       a new project with the notes and tempo of a MIDI file

Every command prints JSON. Exit code: 0 done, 1 refused, 2 wrong usage.`;

class Refused extends Error {
  readonly problems: Problem[];
  constructor(problems: Problem[]) {
    super('refused');
    this.problems = problems;
  }
}

async function load(path: string): Promise<Project> {
  const result = parseProject(await readFile(path, 'utf8'));
  if (!result.ok) throw new Refused(result.problems);
  return result.value;
}

async function loadJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (e) {
    if (e instanceof SyntaxError)
      throw new Refused([{ code: 'invalid-json', message: e.message, path }]);
    throw e;
  }
}

function need(a: Args, index: number, name: string): string {
  const v = a.positional[index];
  if (!v) throw new UsageError(`missing <${name}>`);
  return v;
}

const summary = (p: Project) => ({
  id: p.id,
  name: p.name,
  schemaVersion: p.schemaVersion,
  revision: p.revision,
  seed: p.seed,
  tempo: p.tempo,
  loop: p.loop,
  master: p.master,
  tracks: p.tracks.map((t) => ({
    ...t,
    devices: p.devices.filter((d) => d.trackId === t.id),
    clips: p.clips
      .filter((c) => c.trackId === t.id)
      .map(({ notes, trackId: _, ...c }) => ({ ...c, noteCount: notes.length })),
    automation: p.automation
      .filter((l) => l.trackId === t.id)
      .map(({ points, trackId: _, ...l }) => ({ ...l, pointCount: points.length })),
  })),
  generators: p.generators,
  samples: p.samples.map(({ data: _, ...s }) => ({ ...s, seconds: s.frames / s.rate })),
});

async function write(path: string, content: string | Uint8Array, force: boolean) {
  if (existsSync(path) && !force)
    throw new UsageError(`${path} exists; use --force to overwrite it`);
  await writeFile(path, content);
}

async function midiImport(path: string, a: Args) {
  const out = text(a, 'out');
  if (!out) throw new UsageError('give --out <file>');
  let midi: MidiImport;
  try {
    midi = readMidi(await readFile(path), () => crypto.randomUUID());
  } catch (e) {
    if (e instanceof SmfError) throw new Refused([{ code: 'invalid-shape', message: e.message }]);
    throw e;
  }
  const id = `prj_${crypto.randomUUID()}`;
  const name = text(a, 'name') ?? basename(path, extname(path)).slice(0, 80);
  const made = { ...createProject('empty', id, hashKeys(id)), name };
  const commands = importCommands(midi, true);
  if (!midi.parts.length)
    throw new Refused([{ code: 'invalid-shape', message: 'there are no notes in this file' }]);
  const named = validateProject(made);
  if (!named.ok) throw new Refused(named.problems);
  const result = applyBatch(made, { expectedRevision: made.revision, commands });
  if (!result.ok) throw new Refused(result.problems);
  await write(out, serializeProject(result.value.project), a.flags.has('force'));
  return { ok: true, path: out, warnings: midi.warnings, ...summary(result.value.project) };
}

async function dispatch(name: string | undefined, a: Args): Promise<unknown> {
  switch (name) {
    case 'new': {
      const path = need(a, 0, 'file');
      const template = (text(a, 'template') ?? 'empty') as Template;
      if (!TEMPLATES.includes(template))
        throw new UsageError(`--template is ${TEMPLATES.join(', ')}`);
      const id = `prj_${crypto.randomUUID()}`;
      const made = createProject(template, id, hashKeys(id));
      const title = text(a, 'name');
      const checked = validateProject(title === undefined ? made : { ...made, name: title });
      if (!checked.ok) throw new Refused(checked.problems);
      const project = checked.value;
      await write(path, serializeProject(project), a.flags.has('force'));
      return { ok: true, path, ...summary(project) };
    }
    case 'inspect': {
      const project = await load(need(a, 0, 'file'));
      return a.flags.has('full') ? withoutSampleData(project) : summary(project);
    }
    case 'validate': {
      const p = await load(need(a, 0, 'file'));
      return { ok: true, id: p.id, revision: p.revision, schemaVersion: p.schemaVersion };
    }
    case 'events':
      return resolveEvents(await load(need(a, 0, 'file')));
    case 'candidates': {
      const project = await load(need(a, 0, 'file'));
      const id = need(a, 1, 'generatorId');
      const g = project.generators.find((x) => x.id === id);
      if (g?.type !== 'variation')
        throw new Refused([
          { code: 'unknown-id', targetId: id, message: `"${id}" is not a variation rule` },
        ]);
      return variationCandidates(project, g);
    }
    case 'commands':
      return commandCatalog(a.positional[0]);
    case 'schema':
      return projectJsonSchema();
    case 'apply': {
      const path = need(a, 0, 'file');
      const before = await load(path);
      const result = applyBatch(before, await loadJson(need(a, 1, 'edits.json')));
      if (!result.ok) throw new Refused(result.problems);
      const { project, createdIds, label } = result.value;
      const out = text(a, 'out');
      const dryRun = a.flags.has('dry-run');
      if (!dryRun && !out) throw new UsageError('give --out <file>, or --dry-run to only look');
      if (!dryRun && out) await write(out, serializeProject(project), a.flags.has('force'));
      return {
        ok: true,
        dryRun,
        ...(dryRun ? {} : { path: out }),
        label,
        fromRevision: before.revision,
        toRevision: project.revision,
        createdIds,
        changes: diffProjects(before, project),
      };
    }
    case 'diff':
      return diffProjects(await load(need(a, 0, 'before')), await load(need(a, 1, 'after')));
    case 'render': {
      const project = await load(need(a, 0, 'file'));
      try {
        return await renderCommand(project, a);
      } catch (e) {
        if (e instanceof RangeError)
          throw new Refused([{ code: 'out-of-range', message: e.message }]);
        throw e;
      }
    }
    case 'wav-import': {
      const before = await load(need(a, 0, 'file'));
      const path = need(a, 1, 'wav');
      const out = text(a, 'out');
      if (!out) throw new UsageError('give --out <file>');
      try {
        const { wav, commands } = await wavCommands(before, path, a);
        const result = applyBatch(before, { expectedRevision: before.revision, commands });
        if (!result.ok) throw new Refused(result.problems);
        const { project } = result.value;
        await write(out, serializeProject(project), a.flags.has('force'));
        const changes = diffProjects(before, project);
        return { ok: true, path: out, warnings: wav.warnings, changes };
      } catch (e) {
        if (e instanceof WavError)
          throw new Refused([{ code: 'invalid-shape', message: e.message }]);
        throw e;
      }
    }
    case 'midi-export': {
      const project = await load(need(a, 0, 'file'));
      const out = text(a, 'out');
      if (!out) throw new UsageError('give --out <mid>');
      await write(out, projectToMidi(project), a.flags.has('force'));
      return { ok: true, path: out };
    }
    case 'midi-import':
      return midiImport(need(a, 0, 'mid'), a);
    default:
      throw new UsageError(name ? `there is no command "${name}"` : 'no command');
  }
}

const VALUES = [
  'template',
  'name',
  'out',
  'range',
  'clip',
  'mode',
  'tracks',
  'rate',
  'track',
  'at',
  'piece',
];
const SWITCHES = ['full', 'dry-run', 'force', 'stems', 'help'];

/** Runs one command and returns the exit code. */
export async function runCli(argv: readonly string[], io: Io): Promise<number> {
  try {
    const a = parseArgs(argv, VALUES, SWITCHES);
    const name = a.positional.shift();
    if (a.flags.has('help') || name === 'help') {
      io.out(USAGE);
      return 0;
    }
    io.out(JSON.stringify(await dispatch(name, a), null, 2));
    return 0;
  } catch (e) {
    if (e instanceof Refused) {
      io.err(JSON.stringify({ ok: false, problems: e.problems }, null, 2));
      return 1;
    }
    if (e instanceof UsageError) {
      io.err(`${e.message}\n\n${USAGE}`);
      return 2;
    }
    if (e instanceof Error && 'code' in e) {
      io.err(JSON.stringify({ ok: false, problems: [{ code: e.code, message: e.message }] }));
      return 1;
    }
    throw e;
  }
}
