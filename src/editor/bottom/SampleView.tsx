import type { Command } from '../../commands/batch.ts';
import type { Device } from '../../project/schema.ts';
import { useApp, useProject } from '../app.ts';
import { type DragMove, startDrag } from '../kit/drag.ts';
import { Button } from '../kit/index.tsx';
import { PEAKS, samplePeaks, wavePath } from '../sample-peaks.ts';
import { loadWav } from '../wav-import.ts';
import { deviceCurve } from './device-curves.ts';

const W = PEAKS;
const H = 56;

const useSample = (device: Device) =>
  useProject().samples.find((s) => s.id === device.sampleId) ?? null;

/** The name of the sampler's sound; a press chooses another file. */
export function SampleButton({ device }: { device: Device }) {
  const app = useApp();
  const sample = useSample(device);
  return (
    <Button
      variant={sample ? 'default' : 'primary'}
      className="sample-button"
      aria-label="Load WAV file"
      tip={sample ? `${sample.name}: choose another WAV file` : 'Choose a WAV file'}
      onClick={() => void loadWav(app, device.id)}
    >
      {sample?.name ?? 'Load WAV…'}
    </Button>
  );
}

/** The sound with the part that is played; its ends can be dragged. */
export function SampleView({ device }: { device: Device }) {
  const { session } = useApp();
  const sample = useSample(device);
  if (!sample) return <p className="graph sample-empty">Drop a WAV file here</p>;

  const value = (id: string) => Number(device.params[id]);
  const [start, end, peaks] = [value('start'), value('end'), samplePeaks(sample)];
  const line = deviceCurve('sample', device)
    .map(([x, y], i) => `${i ? 'L' : 'M'}${x * W} ${(1 - y) * H}`)
    .join('');
  const drag = (e: React.PointerEvent<HTMLElement>, param: string) => {
    if (e.button !== 0) return;
    const { width = 1 } = e.currentTarget.parentElement?.getBoundingClientRect() ?? {};
    const low = param === 'start' ? 0 : value('start');
    const high = param === 'end' ? 1 : value('end');
    const commands = ({ dx }: DragMove): Command[] => {
      const v = Math.min(high, Math.max(low, value(param) + dx / width));
      return [
        { op: 'device.update', deviceId: device.id, params: { [param]: Number(v.toFixed(4)) } },
      ];
    };
    startDrag(e, {
      move: (m) => session.preview(commands(m)),
      end: (last) =>
        last ? session.run('Part of the sound', commands(last)) : session.dropPreview(),
      threshold: 1,
    });
  };
  const handles = [
    { param: 'start', label: 'Start' },
    { param: 'end', label: 'End' },
    ...(device.params.mode === 'loop' ? [{ param: 'loopStart', label: 'Loop start' }] : []),
  ];
  return (
    <div className="sample-view">
      <svg
        className="graph"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path className="graph-fill" d={`${line}Z`} />
        <path className="sample-rest" d={wavePath(peaks, 0, 1, { x: 0, width: W, height: H })} />
        {end > start && (
          <path
            className="sample-wave"
            d={wavePath(peaks, start, end, { x: start * W, width: (end - start) * W, height: H })}
          />
        )}
      </svg>
      {handles.map(({ param, label }) => (
        <div
          key={param}
          className="sample-handle"
          data-handle={param}
          title={`${label}: drag`}
          style={{ left: `${value(param) * 100}%` }}
          onPointerDown={(e) => drag(e, param)}
        />
      ))}
    </div>
  );
}
