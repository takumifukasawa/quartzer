import { hashKeys } from '../procedural/random.ts';
import { resolveEvents } from '../procedural/resolve.ts';
import { deviceDef } from '../project/params.ts';
import { decodeSamples } from '../project/samples.ts';
import type { AutomationLane, Device, Project } from '../project/schema.ts';
import { syncedParams } from '../project/tempo-sync.ts';
import { ticksToSeconds } from '../project/time.ts';
import type {
  CurvePoint,
  Plan,
  PlanDevice,
  PlanEvent,
  PlanSample,
  PlanSounds,
} from './core/plan.ts';

/** The project as the engine plays it. */
export function compile(project: Project): Plan {
  const { bpm } = project.tempo;
  const curve = (lane: AutomationLane): CurvePoint[] =>
    lane.points.map((p) => ({
      time: ticksToSeconds(p.tick, bpm),
      value: p.value,
      hold: p.curve === 'hold',
    }));
  const lanes = project.automation.filter((l) => l.enabled && l.points.length > 0);
  const curvesOf = (match: (l: AutomationLane) => boolean) =>
    Object.fromEntries(lanes.filter(match).map((l) => [l.target.param, curve(l)]));
  const soundsOf = (d: Device): { sounds?: PlanSounds } => {
    const ids = Object.entries({ ...(d.sampleId ? { main: d.sampleId } : {}), ...d.pads });
    const sounds = ids.flatMap(([slot, sampleId]): [string, PlanSample][] => {
      const s = project.samples.find((x) => x.id === sampleId);
      if (!s) return [];
      const { id, rate, channels, frames } = s;
      return [[slot, { id, rate, channels, frames, data: decodeSamples(s) }]];
    });
    return sounds.length ? { sounds: Object.fromEntries(sounds) } : {};
  };
  const device = (d: Device): PlanDevice => ({
    id: d.id,
    type: d.type,
    enabled: d.enabled,
    params: syncedParams(d.type, d.params, bpm),
    curves: curvesOf((l) => l.target.kind === 'device' && l.target.deviceId === d.id),
    logCurves: Object.entries(deviceDef(d.type).params).flatMap(([id, def]) =>
      def.kind === 'number' && def.scale === 'log' ? [id] : [],
    ),
    ...soundsOf(d),
  });

  const events = new Map<string, PlanEvent[]>(project.tracks.map((t) => [t.id, []]));
  for (const e of resolveEvents(project))
    events.get(e.trackId)?.push({
      key: `${e.clipId}/${e.noteId}`,
      clipId: e.clipId,
      start: e.start,
      duration: e.duration,
      pitch: e.pitch,
      velocity: e.velocity,
      noiseSeed: hashKeys(project.seed, e.clipId, e.noteId, 'noise'),
    });

  const anySolo = project.tracks.some((t) => t.solo);
  return {
    bpm,
    masterGain: project.master.gain,
    tracks: project.tracks.map((t) => {
      const own = project.devices.filter((d) => d.trackId === t.id);
      const instrument = own.find((d) => deviceDef(d.type).role === 'instrument');
      return {
        id: t.id,
        gain: t.gain,
        pan: t.pan,
        curves: curvesOf((l) => l.target.kind === 'track' && l.trackId === t.id),
        audible: !t.mute && (!anySolo || t.solo),
        instrument: instrument ? device(instrument) : null,
        effects: own.filter((d) => deviceDef(d.type).role === 'effect').map(device),
        events: events.get(t.id) ?? [],
      };
    }),
  };
}
