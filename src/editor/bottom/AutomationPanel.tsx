import { useEffect, useRef, useState } from 'react';
import type { Command } from '../../commands/batch.ts';
import { projectEndSeconds } from '../../procedural/resolve.ts';
import type { AutomationLane, AutomationPoint } from '../../project/schema.ts';
import { formatBarBeat, formatSeconds, ticksToSeconds, TICKS_PER_BAR } from '../../project/time.ts';
import { secondsToWholeTicks, useApp, useProject, useView } from '../app.ts';
import { type DragMove, startDrag } from '../kit/drag.ts';
import { Button, ParamField, Segmented, Select, specOf, Switch } from '../kit/index.tsx';
import { Playhead } from '../Playhead.tsx';
import { gridStyle, secondsGrid, snapTicks, ticksGrid } from '../timeline.ts';
import { laneOf, type TargetOption, targetOptions } from './automation-targets.ts';
import { fromPosition, toPosition } from '../kit/scale.ts';

const PAD = 8;

export function AutomationPanel({ trackId }: { trackId: string }) {
  const { session } = useApp();
  const project = useProject();
  const [choice, setChoice] = useState('gain');
  const [pointId, setPointId] = useState<string | null>(null);
  const options = targetOptions(project, trackId);
  const option = options.find((o) => o.id === choice) ?? options[0];
  if (!option) return null;
  const lane = laneOf(project, trackId, option.target);
  const point = lane?.points.find((p) => p.id === pointId);
  const bars = `${lane ? lane.points.length : 0} points`;
  return (
    <div className="automation">
      <div className="tools">
        <Select
          label="Automated parameter"
          items={options.map((o) => {
            const l = laneOf(project, trackId, o.target);
            return {
              id: o.id,
              label: o.label,
              ...(l ? { hint: `${l.points.length} points` } : {}),
            };
          })}
          value={option.id}
          onChange={(id) => {
            setChoice(id);
            setPointId(null);
          }}
        />
        {lane && (
          <>
            <Switch
              label="Automation on"
              value={lane.enabled}
              onChange={(enabled) =>
                session.run('Automation on / off', [
                  { op: 'automation.update', laneId: lane.id, enabled },
                ])
              }
            />
            <span className="muted">{bars}</span>
          </>
        )}
        <span className="spacer" />
        {lane && point && (
          <>
            <span className="muted">
              {formatBarBeat(point.tick)} ·{' '}
              {formatSeconds(ticksToSeconds(point.tick, project.tempo.bpm))}
            </span>
            <div className="field-point">
              <ParamField
                def={option.def}
                label="Point value"
                value={point.value}
                edit={(value) => [
                  { op: 'automation.updatePoint', laneId: lane.id, pointId: point.id, value },
                ]}
              />
            </div>
            <Segmented
              aria-label="Curve to the next point"
              items={[
                { id: 'linear', label: 'Ramp' },
                { id: 'hold', label: 'Hold' },
              ]}
              value={point.curve}
              onChange={(curve) =>
                session.run('Curve', [
                  {
                    op: 'automation.updatePoint',
                    laneId: lane.id,
                    pointId: point.id,
                    curve: curve as 'linear' | 'hold',
                  },
                ])
              }
            />
          </>
        )}
        {lane && (
          <Button
            variant="danger"
            onClick={() =>
              session.run('Remove automation', [{ op: 'automation.remove', laneId: lane.id }])
            }
          >
            Remove
          </Button>
        )}
      </div>
      <Curve
        key={option.id}
        trackId={trackId}
        option={option}
        lane={lane}
        selected={pointId}
        onSelect={setPointId}
      />
    </div>
  );
}

function Curve({
  trackId,
  option,
  lane,
  selected,
  onSelect,
}: {
  trackId: string;
  option: TargetOption;
  lane: AutomationLane | undefined;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { session, view } = useApp();
  const project = useProject();
  const time = useView((v) => v.time);
  const box = useRef<HTMLDivElement>(null);
  const clicked = useRef({ id: '', at: 0 });
  const [size, setSize] = useState({ width: 800, height: 160 });
  const { bpm } = project.tempo;
  const { def } = option;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() =>
      setSize({ width: el.clientWidth, height: el.clientHeight }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const points = lane?.points ?? [];
  const seconds = Math.max(
    projectEndSeconds(project),
    ticksToSeconds(points.at(-1)?.tick ?? 0, bpm),
    time === 'bars' ? ticksToSeconds(TICKS_PER_BAR, bpm) : 0.1,
  );
  const scale = size.width / seconds;
  const inner = Math.max(1, size.height - PAD * 2);
  const x = (tick: number) => ticksToSeconds(tick, bpm) * scale;
  const y = (value: number) => PAD + (1 - toPosition(def, value)) * inner;
  const placed = (event: { clientX: number; clientY: number; metaKey: boolean }) => {
    const r = (box.current as HTMLElement).getBoundingClientRect();
    const raw = secondsToWholeTicks(Math.max(0, event.clientX - r.left) / scale, bpm);
    return {
      tick: snapTicks(raw, view.get(), bpm, event.metaKey),
      value: fromPosition(def, 1 - (event.clientY - r.top - PAD) / inner),
    };
  };

  const add = (e: React.PointerEvent) => {
    const before = new Set(points.map((p) => p.id));
    const command = (p: { tick: number; value: number }): Command[] =>
      lane
        ? [{ op: 'automation.addPoint', laneId: lane.id, ...p }]
        : [{ op: 'automation.add', trackId, target: option.target, points: [p] }];
    const first = placed(e);
    startDrag(e, {
      move: ({ event }) => session.preview(command(placed(event))),
      end: (last, cancelled) => {
        if (cancelled) return session.dropPreview();
        session.run('Add point', command(last ? placed(last.event) : first));
        const now = laneOf(session.current(), trackId, option.target);
        onSelect(now?.points.find((p) => !before.has(p.id))?.id ?? null);
      },
    });
  };
  const drag = (e: React.PointerEvent, point: AutomationPoint) => {
    if (!lane) return;
    const command = ({ event }: DragMove): Command[] => [
      { op: 'automation.updatePoint', laneId: lane.id, pointId: point.id, ...placed(event) },
    ];
    startDrag(e, {
      move: (m) => session.preview(command(m)),
      end: (last) => (last ? session.run('Move point', command(last)) : session.dropPreview()),
    });
  };
  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const id = (e.target as Element).closest('[data-point]')?.getAttribute('data-point') ?? '';
    const double = e.timeStamp - clicked.current.at < 350 && clicked.current.id === id;
    clicked.current = { id, at: double ? 0 : e.timeStamp };
    const point = points.find((p) => p.id === id);
    if (point && lane && double)
      return void session.run('Delete point', [
        { op: 'automation.removePoint', laneId: lane.id, pointId: id },
      ]);
    if (point) {
      onSelect(id);
      drag(e, point);
    } else if (double) add(e);
    else onSelect(null);
  };

  const flat = y(option.value);
  const last = points.at(-1);
  const path = points
    .map((p, i) => {
      const next = points[i + 1];
      const start = i === 0 ? `M0 ${y(p.value)}L${x(p.tick)} ${y(p.value)}` : '';
      if (!next) return `${start}L${size.width} ${y(p.value)}`;
      const hold = p.curve === 'hold' ? `L${x(next.tick)} ${y(p.value)}` : '';
      return `${start}${hold}L${x(next.tick)} ${y(next.value)}`;
    })
    .join('');
  const grid = time === 'bars' ? ticksGrid(ticksToSeconds(1, bpm) * scale) : secondsGrid(scale);
  const unit = time === 'bars' ? ticksToSeconds(1, bpm) * scale : scale;
  const spec = specOf(def);
  const label = (v: number | undefined) =>
    v === undefined ? '' : `${v}${spec.unit ? ` ${spec.unit}` : ''}`;
  return (
    <div
      className="curve"
      ref={box}
      data-testid="curve"
      style={gridStyle(grid, unit)}
      onPointerDown={onDown}
    >
      <span className="curve-max">{label(spec.max)}</span>
      <span className="curve-min">{label(spec.min)}</span>
      <svg width={size.width} height={size.height} aria-hidden="true">
        {last ? (
          <path d={path} data-off={!lane?.enabled || undefined} />
        ) : (
          <path d={`M0 ${flat}L${size.width} ${flat}`} data-off />
        )}
        {points.map((p) => (
          <circle
            key={p.id}
            data-point={p.id}
            data-selected={p.id === selected || undefined}
            cx={x(p.tick)}
            cy={y(p.value)}
            r={4.5}
          />
        ))}
      </svg>
      {!last && <p className="empty">Double-click to add a point</p>}
      <Playhead toPx={(s) => (s <= seconds ? s * scale : null)} />
    </div>
  );
}
