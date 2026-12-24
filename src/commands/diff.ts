import type { Project } from '../project/schema.ts';

export type Change = {
  kind: 'added' | 'removed' | 'changed';
  /** `tracks`, `clips`, ... or the project field */
  entity: string;
  id?: string;
  /** the name a person knows it by */
  name?: string;
  path: string;
  before?: unknown;
  after?: unknown;
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const hasIds = (v: unknown): v is { id: string }[] =>
  Array.isArray(v) && v.length > 0 && v.every((x) => isObject(x) && typeof x.id === 'string');

type Where = Pick<Change, 'entity' | 'id' | 'name'>;

function compare(before: unknown, after: unknown, path: string, where: Where, out: Change[]) {
  if (before === after) return;
  const listOfIds =
    (hasIds(before) && Array.isArray(after) && (after.length === 0 || hasIds(after))) ||
    (hasIds(after) && Array.isArray(before) && before.length === 0);
  if (listOfIds) {
    const old = new Map((before as { id: string }[]).map((x) => [x.id, x]));
    const now = new Map((after as { id: string }[]).map((x) => [x.id, x]));
    for (const [id, x] of old) {
      const at = `${path}[${id}]`;
      if (now.has(id)) compare(x, now.get(id), at, where, out);
      else out.push({ kind: 'removed', ...where, path: at, before: x });
    }
    for (const [id, x] of now)
      if (!old.has(id)) out.push({ kind: 'added', ...where, path: `${path}[${id}]`, after: x });
    const order = [...now.keys()].filter((id) => old.has(id));
    const oldOrder = [...old.keys()].filter((id) => now.has(id));
    if (order.join() !== oldOrder.join())
      out.push({
        kind: 'changed',
        ...where,
        path: `${path} order`,
        before: oldOrder,
        after: order,
      });
    return;
  }
  if (isObject(before) && isObject(after) && !Array.isArray(before) && !Array.isArray(after)) {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)]))
      compare(before[key], after[key], path ? `${path}.${key}` : key, where, out);
    return;
  }
  if (JSON.stringify(before) !== JSON.stringify(after))
    out.push({ kind: 'changed', ...where, path, before, after });
}

const LISTS = ['tracks', 'clips', 'devices', 'automation', 'generators'] as const;

function nameOf(project: Project, item: { id: string; name?: string; trackId?: string }) {
  if (item.name) return item.name;
  return project.tracks.find((t) => t.id === item.trackId)?.name;
}

/** What changed between two states of a project, by id. The revision itself is left out. */
export function diffProjects(before: Project, after: Project): Change[] {
  const out: Change[] = [];
  for (const key of ['name', 'seed', 'tempo', 'loop', 'master'] as const)
    compare(before[key], after[key], key, { entity: key }, out);
  for (const list of LISTS) {
    const old = new Map<string, { id: string }>(before[list].map((x) => [x.id, x]));
    const now = new Map<string, { id: string }>(after[list].map((x) => [x.id, x]));
    for (const [id, x] of old) {
      const name = nameOf(before, x);
      const where: Where = { entity: list, id, ...(name ? { name } : {}) };
      if (now.has(id)) compare(x, now.get(id), '', where, out);
      else out.push({ kind: 'removed', ...where, path: '', before: x });
    }
    for (const [id, x] of now) {
      if (old.has(id)) continue;
      const name = nameOf(after, x);
      out.push({
        kind: 'added',
        entity: list,
        id,
        ...(name ? { name } : {}),
        path: '',
        after: x,
      });
    }
  }
  const order = (p: Project) => p.tracks.map((t) => t.id);
  const kept = new Set(order(before).filter((id) => order(after).includes(id)));
  const oldOrder = order(before).filter((id) => kept.has(id));
  const newOrder = order(after).filter((id) => kept.has(id));
  if (oldOrder.join() !== newOrder.join())
    out.push({
      kind: 'changed',
      entity: 'tracks',
      path: 'order',
      before: oldOrder,
      after: newOrder,
    });
  return out;
}
