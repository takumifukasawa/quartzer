import { type Project, SCHEMA_VERSION } from '../project/schema.ts';
import { TICKS_PER_BAR } from '../project/time.ts';
import { applyBatch, type Command } from './batch.ts';

export const TEMPLATES = ['one-shot', 'loop', 'empty'] as const;
export type Template = (typeof TEMPLATES)[number];

const NAMES: Record<Template, string> = {
  'one-shot': 'New one-shot',
  loop: 'New loop',
  empty: 'Untitled',
};

const COMMANDS_OF: Record<Template, Command[]> = {
  empty: [],
  'one-shot': [
    { op: 'track.add', id: 'sfx', name: 'SFX', instrumentId: 'sfx-synth' },
    {
      op: 'clip.add',
      id: 'sfx-1',
      trackId: 'sfx',
      name: 'One-shot',
      start: 0,
      timeBase: 'seconds',
      duration: 0.5,
    },
  ],
  loop: [
    { op: 'track.add', id: 'lead', name: 'Lead', instrumentId: 'lead-synth' },
    { op: 'track.add', id: 'bass', name: 'Bass', instrumentId: 'bass-synth' },
    { op: 'track.add', id: 'drums', name: 'Drums', instrument: 'drums', instrumentId: 'drums-kit' },
    ...(['lead', 'bass', 'drums'] as const).map((id): Command => ({
      op: 'clip.add',
      id: `${id}-1`,
      trackId: id,
      start: 0,
      timeBase: 'ticks',
      duration: TICKS_PER_BAR * 2,
    })),
    { op: 'loop.set', enabled: true, start: 0, end: TICKS_PER_BAR * 2 },
  ],
};

/** A new project at revision 0. The templates have tracks and clips but no notes. */
export function createProject(template: Template, id: string, seed: number): Project {
  const base: Project = {
    format: 'quartzer',
    schemaVersion: SCHEMA_VERSION,
    id,
    name: NAMES[template],
    revision: 0,
    seed,
    tempo: { bpm: 120 },
    loop: { enabled: false, start: 0, end: TICKS_PER_BAR * 4 },
    master: { gain: 0 },
    tracks: [],
    clips: [],
    devices: [],
    automation: [],
    generators: [],
    samples: [],
  };
  const commands = COMMANDS_OF[template];
  if (!commands.length) return base;
  const result = applyBatch(base, { expectedRevision: 0, commands });
  if (!result.ok) throw new Error(result.problems.map((p) => p.message).join('; '));
  return { ...result.value.project, revision: 0 };
}
