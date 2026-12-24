import { z } from 'zod';
import { type AutomationPoint, zCurve, zId, zPoint, zTarget, zTick } from '../project/schema.ts';
import { assign, command, CommandError, find, removeWhere } from './define.ts';

const byTick = (a: AutomationPoint, b: AutomationPoint) => a.tick - b.tick;
const newPoint = zPoint.partial({ id: true, curve: true });

export const automationCommands = {
  'automation.add': command({
    description:
      'Add an automation lane for a parameter marked automatable. While it is enabled and has points it replaces the parameter value.',
    args: z.strictObject({
      id: zId.optional(),
      trackId: zId,
      target: zTarget,
      points: z.array(newPoint).optional(),
    }),
    apply: (d, a, ctx) => {
      find(d, 'tracks', a.trackId);
      d.automation.push({
        id: ctx.newId('aut', a.id),
        trackId: a.trackId,
        target: a.target,
        enabled: true,
        points: (a.points ?? [])
          .map((p) => ({ curve: 'linear' as const, ...p, id: ctx.newId('pt', p.id) }))
          .sort(byTick),
      });
    },
  }),
  'automation.update': command({
    description: 'Switch a lane on and off.',
    args: z.strictObject({ laneId: zId, enabled: z.boolean() }),
    apply: (d, a) => {
      find(d, 'automation', a.laneId).enabled = a.enabled;
    },
  }),
  'automation.remove': command({
    description: 'Remove a lane; the parameter value applies again.',
    args: z.strictObject({ laneId: zId }),
    apply: (d, { laneId }) => {
      find(d, 'automation', laneId);
      removeWhere(d.automation, (l) => l.id === laneId);
    },
  }),
  'automation.addPoint': command({
    description: 'Add a point to a lane, its value in the unit of the parameter.',
    args: newPoint.extend({ laneId: zId }),
    apply: (d, { laneId, id, curve, ...p }, ctx) => {
      const lane = find(d, 'automation', laneId);
      lane.points.push({ ...p, curve: curve ?? 'linear', id: ctx.newId('pt', id) });
      lane.points.sort(byTick);
    },
  }),
  'automation.updatePoint': command({
    description: 'Move a point or change its curve.',
    args: z.strictObject({
      laneId: zId,
      pointId: zId,
      tick: zTick.optional(),
      value: z.number().optional(),
      curve: zCurve.optional(),
    }),
    apply: (d, { laneId, pointId, ...given }) => {
      const lane = find(d, 'automation', laneId);
      const point = lane.points.find((p) => p.id === pointId);
      if (!point)
        throw new CommandError('unknown-id', `point "${pointId}" does not exist`, pointId);
      assign(point, given);
      lane.points.sort(byTick);
    },
  }),
  'automation.removePoint': command({
    description: 'Remove a point.',
    args: z.strictObject({ laneId: zId, pointId: zId }),
    apply: (d, { laneId, pointId }) => {
      const lane = find(d, 'automation', laneId);
      if (!lane.points.some((p) => p.id === pointId))
        throw new CommandError('unknown-id', `point "${pointId}" does not exist`, pointId);
      removeWhere(lane.points, (p) => p.id === pointId);
    },
  }),
};
