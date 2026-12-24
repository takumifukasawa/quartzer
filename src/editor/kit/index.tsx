/**
 * The only door to vernia-ui: panels import their controls from here. Values that belong to a
 * parameter go through `ParamField`, which also makes one drag one undo step.
 */
import { NumberField, type NumberSpec, Segmented, ToggleButton } from 'vernia-ui';
import type { Command } from '../../commands/batch.ts';
import type { NumberParam } from '../../project/params.ts';
import { useApp } from '../app.ts';
import { useEdit } from './use-edit.ts';

export { Checkbox, NumberField, type NumberSpec, Segmented, Switch } from 'vernia-ui';
export { Button, IconButton, TextField } from 'vernia-ui/experimental';
export { Dialog } from './Dialog.tsx';
export { Fader } from './Fader.tsx';
export { ParamKnob } from './ParamKnob.tsx';
export { Icons } from './icons.tsx';
export { Menu, type MenuItem, Select } from './Menu.tsx';

const tidy = (v: number) => Number(v.toPrecision(10));

export function specOf(p: NumberParam): NumberSpec {
  const factor = p.display?.factor ?? 1;
  const unit = p.display?.unit ?? p.unit;
  return {
    min: tidy(p.min * factor),
    max: tidy(p.max * factor),
    step: tidy(p.step * factor),
    snap: tidy(p.snap * factor),
    precision: p.display?.precision ?? p.precision,
    ...(unit ? { unit } : {}),
    ...(p.scale ? { scale: p.scale } : {}),
  };
}

type EditFieldProps = {
  label: string;
  value: number;
  spec: NumberSpec;
  /** the commands that set the value */
  edit: (v: number) => readonly Command[];
  defaultValue?: number;
  disabled?: boolean;
  tip?: string;
  testId?: string;
};

/** A number of the project: heard while it is dragged, one undo step when released. */
export function EditField(p: EditFieldProps) {
  const handlers = useEdit(p.label, p.edit);
  return (
    <NumberField
      label={p.label}
      value={p.value}
      spec={p.spec}
      {...(p.defaultValue === undefined ? {} : { defaultValue: p.defaultValue })}
      {...(p.disabled ? { disabled: true } : {})}
      {...(p.tip === undefined ? {} : { tip: p.tip })}
      {...(p.testId ? { 'data-testid': p.testId } : {})}
      {...handlers}
    />
  );
}

/** A parameter of the table in `project/params.ts`, in the unit it is shown in. */
export function ParamField({
  def,
  value,
  edit,
  label,
  disabled,
  testId,
}: {
  def: NumberParam;
  value: number;
  edit: (v: number) => readonly Command[];
  /** accessible name when the parameter's own is not enough */
  label?: string;
  disabled?: boolean;
  testId?: string;
}) {
  const factor = def.display?.factor ?? 1;
  const spec = specOf(def);
  const toStored = (shown: number) => {
    const v = tidy(shown / factor);
    const whole = def.integer ? Math.round(v) : v;
    return Math.min(def.max, Math.max(def.min, whole));
  };
  return (
    <EditField
      label={label ?? def.label}
      value={tidy(value * factor)}
      spec={spec}
      defaultValue={tidy(def.default * factor)}
      edit={(v) => edit(toStored(v))}
      tip={`${def.description}. Drag, click to type, double-click to reset`}
      {...(disabled ? { disabled } : {})}
      {...(testId ? { testId } : {})}
    />
  );
}

/** A square On / Off with a letter or an icon. */
export function Toggle({
  label,
  value,
  onChange,
  children,
  tone,
  disabled,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  children: React.ReactNode;
  tone?: 'mute' | 'solo';
  disabled?: boolean;
}) {
  return (
    <span className="toggle" data-tone={tone}>
      <ToggleButton
        label={label}
        value={value}
        onChange={onChange}
        icon={children}
        tip={label}
        {...(disabled ? { disabled } : {})}
      />
    </span>
  );
}

export function TimeSwitch() {
  const { view } = useApp();
  return (
    <Segmented
      aria-label="Time display"
      items={[
        { id: 'bars', label: 'Bars', tip: 'Bars and beats' },
        { id: 'seconds', label: 'Seconds', tip: 'Seconds and milliseconds' },
      ]}
      value={view.get().time}
      onChange={(id) => view.set({ time: id as 'bars' | 'seconds' })}
    />
  );
}
