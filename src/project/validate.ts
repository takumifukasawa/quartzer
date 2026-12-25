import type { z } from 'zod';
import { deviceDef, type ParamDef, paramDef, paramProblem, TRACK_PARAMS } from './params.ts';
import type { Problem, Result } from './problems.ts';
import { sampleDataProblem, samplesProblems } from './samples.ts';
import {
  type AutomationTarget,
  type Clip,
  MAX_CLIP_SECONDS,
  type Project,
  SCHEMA_VERSION,
  zProject,
} from './schema.ts';

export const zodProblems = (
  error: z.ZodError,
  code: Problem['code'] = 'invalid-shape',
): Problem[] =>
  error.issues.map((i) => ({ code, message: i.message, path: i.path.map(String).join('.') }));

/** Why a time in the clip's base cannot be used, or null. Ticks are whole numbers. */
export function clipTimeProblem(clip: Pick<Clip, 'timeBase'>, value: number): string | null {
  if (clip.timeBase === 'ticks')
    return Number.isInteger(value) ? null : 'must be a whole number of ticks';
  return value <= MAX_CLIP_SECONDS ? null : `must be at most ${MAX_CLIP_SECONDS} s`;
}

export function targetParam(
  project: Project,
  trackId: string,
  target: AutomationTarget,
): ParamDef | undefined {
  if (target.kind === 'track') return TRACK_PARAMS[target.param];
  const device = project.devices.find((d) => d.id === target.deviceId && d.trackId === trackId);
  return device && paramDef(device.type, target.param);
}

export const sameTarget = (a: AutomationTarget, b: AutomationTarget): boolean =>
  a.kind === b.kind &&
  a.param === b.param &&
  (a.kind !== 'device' || b.kind !== 'device' || a.deviceId === b.deviceId);

/** References, ranges and the other rules a shape check cannot see. */
export function integrityProblems(p: Project): Problem[] {
  const out: Problem[] = [];
  const add = (code: Problem['code'], path: string, targetId: string, message: string) =>
    out.push({ code, path, targetId, message });

  const ids = new Set<string>();
  const unique = (list: readonly { id: string }[], path: string, seen = ids) =>
    list.forEach((x, i) => {
      if (seen.has(x.id))
        add('duplicate-id', `${path}.${i}.id`, x.id, `id "${x.id}" is used twice`);
      seen.add(x.id);
    });
  unique(p.tracks, 'tracks');
  unique(p.clips, 'clips');
  unique(p.devices, 'devices');
  unique(p.automation, 'automation');
  unique(p.generators, 'generators');
  unique(p.samples, 'samples');
  out.push(...samplesProblems(p));

  const tracks = new Set(p.tracks.map((t) => t.id));
  const clips = new Map(p.clips.map((c) => [c.id, c]));
  const devices = new Map(p.devices.map((d) => [d.id, d]));
  const needTrack = (trackId: string, path: string, owner: string) => {
    if (!tracks.has(trackId))
      add('unknown-id', `${path}.trackId`, owner, `track "${trackId}" does not exist`);
  };

  if (p.loop.end <= p.loop.start)
    add('out-of-range', 'loop.end', 'loop', 'the loop must end after it starts');

  p.clips.forEach((c, i) => {
    const path = `clips.${i}`;
    needTrack(c.trackId, path, c.id);
    unique(c.notes, `${path}.notes`, new Set());
    if (c.duration <= 0)
      add('out-of-range', `${path}.duration`, c.id, 'a clip needs a duration above 0');
    const bad = clipTimeProblem(c, c.duration);
    if (bad) add('out-of-range', `${path}.duration`, c.id, `duration ${bad}`);
    c.notes.forEach((n, j) => {
      if (n.duration <= 0)
        add('out-of-range', `${path}.notes.${j}.duration`, n.id, 'a note needs a duration above 0');
      for (const key of ['start', 'duration'] as const) {
        const problem = clipTimeProblem(c, n[key]);
        if (problem) add('out-of-range', `${path}.notes.${j}.${key}`, n.id, `${key} ${problem}`);
      }
    });
  });

  const instruments = new Map<string, string>();
  p.devices.forEach((d, i) => {
    const path = `devices.${i}`;
    needTrack(d.trackId, path, d.id);
    const def = deviceDef(d.type);
    if (def.role === 'instrument') {
      const other = instruments.get(d.trackId);
      if (other) add('conflict', path, d.id, `track already has the instrument "${other}"`);
      instruments.set(d.trackId, d.id);
    }
    for (const id of Object.keys(def.params))
      if (!Object.hasOwn(d.params, id))
        add('invalid-shape', `${path}.params.${id}`, d.id, 'missing parameter');
    for (const [id, value] of Object.entries(d.params)) {
      const param = paramDef(d.type, id);
      const problem = param ? paramProblem(param, value) : `${d.type} has no such parameter`;
      if (problem) add('out-of-range', `${path}.params.${id}`, d.id, `${id} ${problem}`);
    }
  });

  p.automation.forEach((lane, i) => {
    const path = `automation.${i}`;
    needTrack(lane.trackId, path, lane.id);
    unique(lane.points, `${path}.points`, new Set());
    const def = targetParam(p, lane.trackId, lane.target);
    if (!def || def.kind !== 'number' || !def.automatable) {
      add('unknown-id', `${path}.target`, lane.id, 'the target is not an automatable parameter');
      return;
    }
    if (
      p.automation.some(
        (o, j) => j < i && o.trackId === lane.trackId && sameTarget(o.target, lane.target),
      )
    )
      add('conflict', `${path}.target`, lane.id, 'the parameter already has a lane');
    lane.points.forEach((pt, j) => {
      const problem = paramProblem(def, pt.value);
      if (problem)
        add('out-of-range', `${path}.points.${j}.value`, pt.id, `${lane.target.param} ${problem}`);
      const prev = lane.points[j - 1];
      if (prev && prev.tick > pt.tick)
        add('conflict', `${path}.points.${j}.tick`, pt.id, 'points must be in time order');
    });
  });

  const perOwner = new Set<string>();
  p.generators.forEach((g, i) => {
    const path = `generators.${i}`;
    const owner = `${g.type}:${g.type === 'variation' ? g.trackId : g.clipId}`;
    if (perOwner.has(owner)) add('conflict', path, g.id, `there is already a ${g.type} here`);
    perOwner.add(owner);
    if (g.type === 'variation') {
      needTrack(g.trackId, path, g.id);
      const seen = new Set<string>();
      g.items.forEach((item, j) => {
        const at = `${path}.items.${j}`;
        const device = devices.get(item.deviceId);
        const def =
          device && device.trackId === g.trackId ? paramDef(device.type, item.param) : undefined;
        if (!def || def.kind !== 'number') {
          add('unknown-id', at, g.id, `"${item.deviceId}.${item.param}" cannot be varied here`);
          return;
        }
        const key = `${item.deviceId}.${item.param}`;
        if (seen.has(key)) add('conflict', at, g.id, `${key} is listed twice`);
        seen.add(key);
        for (const end of ['min', 'max'] as const) {
          const problem = paramProblem(def, item[end]);
          if (problem) add('out-of-range', `${at}.${end}`, g.id, `${item.param} ${end} ${problem}`);
        }
        if (item.min > item.max)
          add('out-of-range', at, g.id, `${item.param}: min is larger than max`);
      });
      return;
    }
    const clip = clips.get(g.clipId);
    if (!clip) add('unknown-id', `${path}.clipId`, g.id, `clip "${g.clipId}" does not exist`);
    else if (clip.timeBase !== 'ticks')
      add('conflict', path, g.id, `${g.type} needs a clip in ticks`);
    if (g.type === 'pattern' && g.velocityMin > g.velocityMax)
      add('out-of-range', path, g.id, 'velocityMin is larger than velocityMax');
  });
  return out;
}

export function validateProject(data: unknown): Result<Project> {
  const parsed = zProject.safeParse(data);
  if (!parsed.success) return { ok: false, problems: zodProblems(parsed.error) };
  const problems = integrityProblems(parsed.data);
  return problems.length ? { ok: false, problems } : { ok: true, value: parsed.data };
}

/** version n to n + 1; add an entry when SCHEMA_VERSION goes up */
export type Migration = (data: Record<string, unknown>) => Record<string, unknown>;
/** gives devices of these types parameters they did not have */
const addParam = (
  data: Record<string, unknown>,
  types: readonly string[],
  added: Record<string, unknown>,
) => {
  const add = (d: unknown) => {
    const { type, params } = (d ?? {}) as { type?: unknown; params?: unknown };
    if (!types.includes(String(type)) || typeof params !== 'object') return d;
    return { ...(d as object), params: { ...added, ...params } };
  };
  return Array.isArray(data.devices) ? { ...data, devices: data.devices.map(add) } : data;
};
export const MIGRATIONS: Readonly<Record<number, Migration>> = {
  // tempo sync came to these devices
  1: (data) =>
    addParam(data, ['delay', 'pingpong', 'flanger', 'phaser', 'tremolo', 'autofilter'], {
      sync: 'off',
    }),
  // recorded sounds
  2: (data) => ({ samples: [], ...data }),
  // the sampler's loop fade
  3: (data) => addParam(data, ['sampler'], { loopFade: 0 }),
};

export function migrate(
  data: unknown,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
  target = SCHEMA_VERSION,
): Result<unknown> {
  const fail = (code: Problem['code'], message: string): Result<unknown> => ({
    ok: false,
    problems: [{ code, message, path: 'schemaVersion' }],
  });
  if (
    typeof data !== 'object' ||
    data === null ||
    (data as { format?: unknown }).format !== 'quartzer'
  )
    return fail('invalid-shape', 'not a Quartzer project (format must be "quartzer")');
  let doc = data as Record<string, unknown>;
  let version = doc.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version))
    return fail('unsupported-version', 'schemaVersion is missing');
  if (version > target)
    return fail(
      'unsupported-version',
      `the file is version ${version}; this Quartzer reads up to ${target}`,
    );
  while (version < target) {
    const step = migrations[version];
    if (!step) return fail('unsupported-version', `version ${version} can no longer be read`);
    doc = { ...step(doc), schemaVersion: version + 1 };
    version += 1;
  }
  return { ok: true, value: doc };
}

/** JSON text to a checked project: parse, migrate, validate. */
export function parseProject(text: string): Result<Project> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, problems: [{ code: 'invalid-json', message: String(e) }] };
  }
  const migrated = migrate(data);
  const checked = migrated.ok ? validateProject(migrated.value) : migrated;
  if (!checked.ok) return checked;
  const problems = checked.value.samples.flatMap((s, i): Problem[] => {
    const message = sampleDataProblem(s);
    return message
      ? [{ code: 'invalid-shape', path: `samples.${i}.data`, targetId: s.id, message }]
      : [];
  });
  return problems.length ? { ok: false, problems } : checked;
}

export const serializeProject = (p: Project): string => `${JSON.stringify(p, null, 2)}\n`;
