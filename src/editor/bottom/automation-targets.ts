import { deviceDef, type NumberParam, TRACK_PARAMS } from '../../project/params.ts';
import type { AutomationTarget, Project } from '../../project/schema.ts';
import { sameTarget } from '../../project/validate.ts';

export type TargetOption = {
  id: string;
  label: string;
  target: AutomationTarget;
  def: NumberParam;
  /** the parameter's value without automation */
  value: number;
};

/** Every parameter of a track that can be automated. */
export function targetOptions(project: Project, trackId: string): TargetOption[] {
  const track = project.tracks.find((t) => t.id === trackId);
  if (!track) return [];
  const own = (['gain', 'pan'] as const).map((param): TargetOption => ({
    id: param,
    label: TRACK_PARAMS[param].label,
    target: { kind: 'track', param },
    def: TRACK_PARAMS[param],
    value: track[param],
  }));
  const devices = project.devices
    .filter((d) => d.trackId === trackId)
    .flatMap((d) =>
      Object.entries(deviceDef(d.type).params).flatMap(([param, def]): TargetOption[] =>
        def.kind === 'number' && def.automatable
          ? [
              {
                id: `${d.id}.${param}`,
                label: `${deviceDef(d.type).label} ${def.label}`,
                target: { kind: 'device', deviceId: d.id, param },
                def,
                value: Number(d.params[param]),
              },
            ]
          : [],
      ),
    );
  return [...own, ...devices];
}

export const laneOf = (project: Project, trackId: string, target: AutomationTarget) =>
  project.automation.find((l) => l.trackId === trackId && sameTarget(l.target, target));
