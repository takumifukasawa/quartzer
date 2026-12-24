import type { Command } from '../../commands/batch.ts';
import { type NumberParam, paramDef } from '../../project/params.ts';
import type { Device } from '../../project/schema.ts';
import { syncedParams } from '../../project/tempo-sync.ts';
import { useApp, useProject } from '../app.ts';
import { startDrag, type DragMove } from '../kit/drag.ts';
import { fromPosition, toPosition } from '../kit/scale.ts';
import { deviceCurve, type GraphId } from './device-curves.ts';

const W = 140;
const H = 56;

/** graphs around a line in the middle */
const MIDDLE = new Set<GraphId>([
  'wave',
  'pitch',
  'drive',
  'eq',
  'resonator',
  'crusher',
  'shaper',
  'chorus',
  'vibrato',
  'ringmod',
  'pingpong',
]);

/** The curve of a group of parameters. The filter's can be dragged: cutoff sideways, resonance up. */
export function DeviceGraph({ device, graph }: { device: Device; graph: GraphId }) {
  const { session } = useApp();
  const { bpm } = useProject().tempo;
  const sounding = { ...device, params: syncedParams(device.type, device.params, bpm) };
  const line = deviceCurve(graph, sounding)
    .map(([x, y], i) => `${i ? 'L' : 'M'}${(x * W).toFixed(1)} ${((1 - y) * H).toFixed(1)}`)
    .join('');
  const middle = MIDDLE.has(graph);
  const base = middle ? H / 2 : H;
  const filter = graph === 'filter';
  const cutoff = paramDef(device.type, 'cutoff') as NumberParam;
  const resonance = paramDef(device.type, 'resonance') as NumberParam;

  const drag = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = toPosition(cutoff, Number(device.params.cutoff));
    const y = toPosition(resonance, Number(device.params.resonance));
    const command = ({ dx, dy }: DragMove): Command[] => [
      {
        op: 'device.update',
        deviceId: device.id,
        params: {
          cutoff: fromPosition(cutoff, x + dx / r.width),
          resonance: fromPosition(resonance, y - dy / (r.height * 2)),
        },
      },
    ];
    startDrag(e, {
      move: (m) => session.preview(command(m)),
      end: (last) => (last ? session.run('Filter', command(last)) : session.dropPreview()),
    });
  };
  return (
    <svg
      className="graph"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      data-graph={graph}
      {...(filter ? { onPointerDown: drag } : {})}
      aria-hidden="true"
    >
      {filter && <title>Drag: cutoff sideways, resonance up and down</title>}
      <path className="graph-grid" d={graphGrid(middle)} />
      <path className="graph-fill" d={`${line}L${W} ${base}L0 ${base}Z`} />
      <path className="graph-line" d={line} />
    </svg>
  );
}

const graphGrid = (middle: boolean) =>
  [0.25, 0.5, 0.75].map((x) => `M${x * W} 0V${H}`).join('') + (middle ? `M0 ${H / 2}H${W}` : '');
