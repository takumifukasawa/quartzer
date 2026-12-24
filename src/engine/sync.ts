import { type ResolvedEvent, resolveEvents } from '../procedural/resolve.ts';
import { targetParam } from '../project/validate.ts';
import type { AutomationTarget, Project } from '../project/schema.ts';
import { formatBarBeat, secondsToTicks, ticksToSeconds } from '../project/time.ts';
import { curveValue } from './core/curve.ts';

export type SyncTime = { playing: boolean; seconds: number; ticks: number; bar: string };

/**
 * What a program outside the editor may read while the project plays (a renderer that draws in
 * time, say). Read-only: changes go through commands.
 */
export type SyncSource = {
  now: () => SyncTime;
  /** notes that start in from <= t < to, seconds */
  events: (from: number, to: number) => ResolvedEvent[];
  /** an automated parameter at a time, or its value where there is no automation */
  value: (trackId: string, target: AutomationTarget, seconds: number) => number | undefined;
  project: () => Project;
};

export function createSyncSource(
  project: () => Project,
  position: () => { playing: boolean; seconds: number },
): SyncSource {
  let cached: { project: Project; events: ResolvedEvent[] } | null = null;
  const events = () => {
    const p = project();
    if (cached?.project !== p) cached = { project: p, events: resolveEvents(p) };
    return cached.events;
  };
  return {
    now: () => {
      const { playing, seconds } = position();
      const ticks = secondsToTicks(seconds, project().tempo.bpm);
      return { playing, seconds, ticks, bar: formatBarBeat(ticks) };
    },
    events: (from, to) => events().filter((e) => e.start >= from && e.start < to),
    value: (trackId, target, seconds) => {
      const p = project();
      const def = targetParam(p, trackId, target);
      if (def?.kind !== 'number') return undefined;
      const lane = p.automation.find(
        (l) =>
          l.enabled &&
          l.points.length > 0 &&
          l.trackId === trackId &&
          JSON.stringify(l.target) === JSON.stringify(target),
      );
      if (lane)
        return curveValue(
          lane.points.map((pt) => ({
            time: ticksToSeconds(pt.tick, p.tempo.bpm),
            value: pt.value,
            hold: pt.curve === 'hold',
          })),
          seconds,
          def.scale === 'log',
        );
      if (target.kind === 'track') return p.tracks.find((t) => t.id === trackId)?.[target.param];
      const value = p.devices.find((d) => d.id === target.deviceId)?.params[target.param];
      return typeof value === 'number' ? value : undefined;
    },
    project,
  };
}
