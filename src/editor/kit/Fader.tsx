import { newSpeedState, sidewaysY, speedAt } from 'vernia-ui';
import type { Command } from '../../commands/batch.ts';
import type { NumberParam } from '../../project/params.ts';
import { startDrag } from './drag.ts';
import { fromPosition, toPosition } from './scale.ts';
import { useEdit } from './use-edit.ts';

/**
 * A vertical fader, which vernia-ui does not have. It moves by vernia-ui's rules for a knob: up is
 * more, sideways changes the speed, Control / Alt are the largest / smallest step, Shift holds the
 * speed, double-click resets.
 */
export function Fader(p: {
  def: NumberParam;
  value: number;
  edit: (v: number) => readonly Command[];
  label: string;
}) {
  const { def, value } = p;
  const { onChange, onDragStart, onDragEnd } = useEdit(p.label, p.edit);
  const at = toPosition(def, value);
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const height = e.currentTarget.clientHeight;
    let speed = newSpeedState(0);
    let position = at;
    let was = 0;
    let started = false;
    startDrag(e, {
      move: ({ dx, dy, event }) => {
        if (!started) onDragStart();
        started = true;
        const key = event.ctrlKey ? 1 : event.altKey ? -1 : 0;
        const next = speedAt(speed, sidewaysY(dx), key, event.shiftKey);
        speed = next.st;
        position = Math.min(1, Math.max(0, position - ((dy - was) / height) * 10 ** next.exp));
        was = dy;
        onChange(fromPosition(def, position));
      },
      end: (_, cancelled) => started && onDragEnd(cancelled ? 'cancel' : 'commit'),
    });
  };
  const key = (e: React.KeyboardEvent) => {
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (e.metaKey || e.ctrlKey) return;
    if (by) {
      const step = e.shiftKey ? def.snap : e.altKey ? def.step / 10 : def.step;
      const next = Math.min(def.max, Math.max(def.min, value + by * step));
      onChange(Number(next.toFixed(def.precision + 1)));
    } else if (e.key === 'Home') onChange(def.min);
    else if (e.key === 'End') onChange(def.max);
    else if (e.key === 'Backspace' || e.key === 'Delete') onChange(def.default);
    else return;
    e.preventDefault();
  };
  return (
    <div
      className="fader"
      role="slider"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={`${p.label} fader`}
      aria-valuemin={def.min}
      aria-valuemax={def.max}
      aria-valuenow={value}
      title={`${def.description}. Drag, double-click to reset`}
      onPointerDown={down}
      onDoubleClick={() => value !== def.default && onChange(def.default)}
      onKeyDown={key}
    >
      <i style={{ bottom: `${at * 100}%` }} />
    </div>
  );
}
