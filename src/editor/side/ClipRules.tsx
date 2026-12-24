import type { Command } from '../../commands/batch.ts';
import { clipGenerators } from '../../procedural/resolve.ts';
import {
  type BeatGenerator,
  type Clip,
  type HumanizeGenerator,
  type PatternGenerator,
  type ScaleName,
  SCALES,
} from '../../project/schema.ts';
import { randomSeed, useApp, useProject } from '../app.ts';
import { pitchName } from '../bottom/note-edits.ts';
import {
  Button,
  EditField,
  IconButton,
  Icons,
  type NumberSpec,
  Select,
  Switch,
} from '../kit/index.tsx';
import { TICK_SNAPS } from '../timeline.ts';
import { BeatStyleRow } from './BeatStyle.tsx';
import { SeedRow } from './SeedRow.tsx';

type Rule = { key: string; label: string; spec: NumberSpec; factor?: number; tip: string };
const whole = (min: number, max: number, unit?: string): NumberSpec => ({
  min,
  max,
  step: 1,
  snap: Math.max(1, Math.round((max - min) / 10)),
  precision: 0,
  ...(unit ? { unit } : {}),
});
const percent = (max: number): NumberSpec => whole(0, max, '%');

const PATTERN: readonly Rule[] = [
  { key: 'range', label: 'Range', spec: whole(1, 28, 'steps'), tip: 'Scale steps above the root' },
  { key: 'density', label: 'Density', spec: percent(100), factor: 100, tip: 'Chance of a note' },
  {
    key: 'gate',
    label: 'Gate',
    spec: { ...percent(400), min: 5 },
    factor: 100,
    tip: 'Note length',
  },
  { key: 'velocityMin', label: 'Vel min', spec: whole(1, 127), tip: 'Softest note' },
  { key: 'velocityMax', label: 'Vel max', spec: whole(1, 127), tip: 'Loudest note' },
];
const BEAT: readonly Rule[] = [
  {
    key: 'density',
    label: 'Density',
    spec: percent(100),
    factor: 100,
    tip: 'More or fewer notes around the ones that make the style',
  },
  {
    key: 'change',
    label: 'Change',
    spec: percent(100),
    factor: 100,
    tip: 'How far each bar differs from the first. 0 repeats it',
  },
  {
    key: 'fillEvery',
    label: 'Fill',
    spec: whole(0, 16, 'bars'),
    tip: 'A fill at the end of every n-th bar, 0 is off',
  },
  {
    key: 'swing',
    label: 'Swing',
    spec: percent(75),
    factor: 100,
    tip: 'Delay of every second 16th',
  },
];
const HUMANIZE: readonly Rule[] = [
  { key: 'velocity', label: 'Velocity', spec: whole(0, 64, '±'), tip: 'Random velocity' },
  { key: 'timing', label: 'Timing', spec: whole(0, 120, '± ticks'), tip: 'Random timing' },
  {
    key: 'accentEvery',
    label: 'Accent',
    spec: whole(0, 16, '/16'),
    tip: 'Every n 16ths, 0 is off',
  },
  { key: 'accentAmount', label: 'Amount', spec: whole(0, 64), tip: 'Velocity on the accents' },
  {
    key: 'swing',
    label: 'Swing',
    spec: percent(75),
    factor: 100,
    tip: 'Delay of every second 16th',
  },
];

type ClipRule = PatternGenerator | BeatGenerator | HumanizeGenerator;

function Rows({ g, rules }: { g: ClipRule; rules: readonly Rule[] }) {
  return rules.map((r) => {
    const factor = r.factor ?? 1;
    const value = (g as unknown as Record<string, number>)[r.key] ?? 0;
    return (
      <div className="rule-row" key={r.key}>
        <span>{r.label}</span>
        <EditField
          label={r.label}
          value={Math.round(value * factor)}
          spec={r.spec}
          tip={r.tip}
          testId={`${g.type}-${r.key}`}
          edit={(v) => {
            const to = factor === 1 ? Math.round(v) : Number((v / factor).toFixed(4));
            const both =
              g.type !== 'pattern'
                ? {}
                : r.key === 'velocityMin' && to > g.velocityMax
                  ? { velocityMax: to }
                  : r.key === 'velocityMax' && to < g.velocityMin
                    ? { velocityMin: to }
                    : {};
            return [{ op: 'generator.update', generatorId: g.id, [r.key]: to, ...both } as Command];
          }}
        />
      </div>
    );
  });
}

function Head({ g, title }: { g: ClipRule; title: string }) {
  const { session } = useApp();
  return (
    <div className="section-head">
      <h3>{title}</h3>
      <Switch
        label={`${title} on`}
        value={g.enabled}
        onChange={(enabled) =>
          session.run(`${title} on / off`, [{ op: 'generator.update', generatorId: g.id, enabled }])
        }
      />
      <span className="spacer" />
      <IconButton
        label={`Remove ${title.toLowerCase()} (bake first to keep the notes)`}
        variant="ghost"
        onClick={() =>
          session.run(`Remove ${title.toLowerCase()}`, [
            { op: 'generator.remove', generatorId: g.id },
          ])
        }
      >
        {Icons.close}
      </IconButton>
    </div>
  );
}

/** The rules that write and shape the notes of a clip in ticks. */
export function ClipRules({ clip }: { clip: Clip }) {
  const { session } = useApp();
  const project = useProject();
  const drums = project.devices.some((d) => d.trackId === clip.trackId && d.type === 'drums');
  const { pattern, beat, humanize } = clipGenerators(project, clip.id);
  const set = (label: string, values: object) =>
    pattern &&
    session.run(label, [{ op: 'generator.update', generatorId: pattern.id, ...values } as Command]);
  return (
    <>
      {pattern && (
        <section className="section" aria-label="Pattern" data-testid="pattern">
          <Head g={pattern} title="Pattern" />
          <SeedRow seed={pattern.seed} generatorId={pattern.id} label="Pattern" />
          <div className="rule-row">
            <span>Scale</span>
            <Select
              label="Scale"
              items={Object.keys(SCALES).map((s) => ({ id: s, label: s }))}
              value={pattern.scale}
              onChange={(scale) => set('Scale', { scale: scale as ScaleName })}
            />
          </div>
          <div className="rule-row">
            <span>Root</span>
            <Select
              label="Root"
              items={Array.from({ length: 61 }, (_, i) => ({
                id: String(i + 24),
                label: pitchName(i + 24),
              }))}
              value={String(pattern.root)}
              onChange={(root) => set('Root', { root: Number(root) })}
            />
          </div>
          <div className="rule-row">
            <span>Step</span>
            <Select
              label="Step"
              items={TICK_SNAPS.filter((s) => s.id !== '0')}
              value={String(pattern.step)}
              onChange={(step) => set('Step', { step: Number(step), excluded: [] })}
            />
          </div>
          <Rows g={pattern} rules={PATTERN} />
        </section>
      )}
      {beat && (
        <section className="section" aria-label="Beat" data-testid="beat">
          <Head g={beat} title="Beat" />
          <SeedRow seed={beat.seed} generatorId={beat.id} label="Beat" />
          <BeatStyleRow g={beat} />
          <Rows g={beat} rules={BEAT} />
        </section>
      )}
      {humanize && (
        <section className="section" aria-label="Humanize" data-testid="humanize">
          <Head g={humanize} title="Humanize" />
          <SeedRow seed={humanize.seed} generatorId={humanize.id} label="Humanize" />
          <Rows g={humanize} rules={HUMANIZE} />
        </section>
      )}
      <section className="section row" aria-label="Clip rules">
        {drums && !beat && (
          <Button
            tip="Write a drum rhythm in a style, with a seed"
            onClick={() =>
              session.run('Add beat', [{ op: 'beat.add', clipId: clip.id, seed: randomSeed() }])
            }
          >
            Add beat
          </Button>
        )}
        {!drums && !pattern && (
          <Button
            tip="Write notes from a scale, with a seed"
            onClick={() =>
              session.run('Add pattern', [
                { op: 'pattern.add', clipId: clip.id, seed: randomSeed() },
              ])
            }
          >
            Add pattern
          </Button>
        )}
        {!humanize && (
          <Button
            tip="Vary velocity and timing, with accents and swing"
            onClick={() =>
              session.run('Add humanize', [
                { op: 'humanize.add', clipId: clip.id, seed: randomSeed() },
              ])
            }
          >
            Add humanize
          </Button>
        )}
        {(pattern || beat || humanize) && (
          <Button
            tip="Turn the result into plain notes. Undo brings the rules back"
            onClick={() => session.run('Bake', [{ op: 'clip.bake', clipId: clip.id }])}
          >
            Bake
          </Button>
        )}
      </section>
    </>
  );
}
