import { arcPath, Knob, valueToAngle } from 'vernia-ui';
import type { Command } from '../../commands/batch.ts';
import type { NumberParam } from '../../project/params.ts';
import { ParamField } from './index.tsx';
import { fromPosition, toPosition } from './scale.ts';
import { useEdit } from './use-edit.ts';

/** the radius of the knob's own arc, in its 100-unit box */
const ARC_RADIUS = 42;

/** A parameter as a knob over its value; the value can be dragged and typed as well. */
export function ParamKnob(p: {
  def: NumberParam;
  value: number;
  edit: (v: number) => readonly Command[];
  label: string;
  testId?: string;
}) {
  const { def } = p;
  const handlers = useEdit(p.label, (at) => p.edit(fromPosition(def, at)));
  const at = toPosition(def, p.value);
  // vernia-ui draws the arc from the left end; around zero it says more from the middle
  const bipolar = def.default === 0 && def.min === -def.max;
  const angles = [0, valueToAngle(at)].sort((a, b) => a - b) as [number, number];
  return (
    <div className="knob" data-bipolar={bipolar || undefined} title={def.description}>
      <Knob
        mode="plain"
        size="big"
        readout="beside"
        label={`${p.label} knob`}
        value={at}
        defaultValue={toPosition(def, def.default)}
        {...handlers}
      />
      {bipolar && (
        <svg className="knob-arc" viewBox="-50 -50 100 100" aria-hidden="true">
          <path d={arcPath(ARC_RADIUS, ...angles)} />
        </svg>
      )}
      <ParamField {...p} />
    </div>
  );
}
