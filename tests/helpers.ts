import { applyBatch, type Command } from '../src/commands/batch.ts';
import { createProject, type Template } from '../src/commands/templates.ts';
import type { Project } from '../src/project/schema.ts';

export const project = (template: Template = 'empty') => createProject(template, 'test', 42);

export function edit(p: Project, ...commands: Command[]): Project {
  const r = applyBatch(p, { expectedRevision: p.revision, commands });
  if (!r.ok) throw new Error(JSON.stringify(r.problems));
  return r.value.project;
}

/** three tracks over eight bars at 120 BPM, with delay and automation */
export function song(): Project {
  let p = edit(project('loop'), { op: 'loop.set', enabled: true, start: 0, end: 3840 * 8 });
  for (const [id, pitch] of [
    ['lead', 72],
    ['bass', 36],
    ['drums', 48],
  ] as const) {
    p = edit(
      p,
      { op: 'clip.update', clipId: `${id}-1`, duration: 3840 * 8 },
      ...Array.from({ length: 32 }, (_, i): Command => ({
        op: 'note.add',
        clipId: `${id}-1`,
        id: `${id}-n${i}`,
        pitch: pitch + (i % 5),
        start: i * 960,
        duration: 480,
        velocity: 100,
      })),
    );
  }
  return edit(
    p,
    { op: 'device.add', id: 'lead-delay', trackId: 'lead', type: 'delay' },
    { op: 'device.add', id: 'lead-verb', trackId: 'lead', type: 'reverb' },
    {
      op: 'automation.add',
      id: 'cut',
      trackId: 'bass',
      target: { kind: 'device', deviceId: 'bass-synth', param: 'cutoff' },
      points: [
        { tick: 0, value: 200 },
        { tick: 3840 * 8, value: 8000 },
      ],
    },
  );
}
