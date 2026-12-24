/**
 * Every adjustable parameter in one table: range, default, unit and how a field shows it. The
 * validator, the command catalogue (CLI), the generators and the editor's panels all read it, so a
 * new device is a new entry here plus its DSP in `engine/`.
 */
export type NumberParam = {
  kind: 'number';
  label: string;
  /** what the parameter does, for the command catalogue and tooltips */
  description: string;
  unit: string;
  min: number;
  max: number;
  default: number;
  /** smallest useful change and the coarse snap interval, in the stored unit */
  step: number;
  snap: number;
  precision: number;
  scale?: 'log';
  /** shown as value * factor (seconds as ms); the stored value never changes */
  display?: { factor: number; unit: string; precision: number };
  automatable?: boolean;
  integer?: boolean;
};
export type EnumParam = {
  kind: 'enum';
  label: string;
  description: string;
  options: readonly string[];
  default: string;
};
export type ParamDef = NumberParam | EnumParam;
export type ParamTable = Readonly<Record<string, ParamDef>>;

type NumberInput = Omit<NumberParam, 'kind' | 'precision' | 'step' | 'snap'> &
  Partial<Pick<NumberParam, 'precision' | 'step' | 'snap'>>;
const num = (p: NumberInput): NumberParam => ({
  kind: 'number',
  precision: 2,
  step: 0.01,
  snap: 0.1,
  ...p,
});
const seconds = (label: string, description: string, min: number, max: number, def: number) =>
  num({
    label,
    description,
    unit: 's',
    min,
    max,
    default: def,
    step: 0.001,
    snap: 0.01,
    precision: 4,
    scale: 'log',
    display: { factor: 1000, unit: 'ms', precision: 1 },
  });
const decibels = (label: string, description: string, min: number, max: number, def: number) =>
  num({ label, description, unit: 'dB', min, max, default: def, step: 0.1, snap: 1, precision: 1 });
const ratio = (label: string, description: string, def: number, max = 1) =>
  num({
    label,
    description,
    unit: '',
    min: 0,
    max,
    default: def,
    display: { factor: 100, unit: '%', precision: 0 },
  });
const cutoff = (def: number): NumberParam =>
  num({
    label: 'Cutoff',
    description: 'Filter cutoff frequency',
    unit: 'Hz',
    min: 20,
    max: 20000,
    default: def,
    step: 1,
    snap: 100,
    precision: 0,
    scale: 'log',
    automatable: true,
  });
const resonance: NumberParam = num({
  label: 'Resonance',
  description: 'Emphasis at the cutoff',
  unit: 'Q',
  min: 0.3,
  max: 20,
  default: 0.7,
  scale: 'log',
});
const filterType: EnumParam = {
  kind: 'enum',
  label: 'Filter',
  description: 'Which side of the cutoff passes',
  options: ['lowpass', 'highpass', 'bandpass'],
  default: 'lowpass',
};

/** at or below this a gain is silence */
export const SILENCE_DB = -60;

export const TRACK_PARAMS = {
  gain: {
    ...decibels('Volume', 'Track volume; -60 dB is silence', SILENCE_DB, 6, 0),
    automatable: true,
  },
  pan: {
    ...num({
      label: 'Pan',
      description: 'Stereo position, -1 left to 1 right',
      unit: '',
      min: -1,
      max: 1,
      default: 0,
      display: { factor: 100, unit: '', precision: 0 },
    }),
    automatable: true,
  },
} satisfies ParamTable;

export const MASTER_GAIN = decibels('Master', 'Master volume', SILENCE_DB, 6, 0);
export const TEMPO_BPM = num({
  label: 'Tempo',
  description: 'Beats per minute',
  unit: 'BPM',
  min: 20,
  max: 300,
  default: 120,
  step: 1,
  snap: 10,
  precision: 2,
});

export type DeviceRole = 'instrument' | 'effect';
export type DeviceDef = {
  role: DeviceRole;
  label: string;
  description: string;
  /** param ids per titled group, in display order */
  groups: readonly { label: string; params: readonly string[] }[];
  params: ParamTable;
};

export const DEVICES = {
  synth: {
    role: 'instrument',
    label: 'Synth',
    description: 'Polyphonic oscillator and noise voice with envelopes and a filter',
    groups: [
      { label: 'Source', params: ['wave', 'transpose', 'detune', 'noise', 'level'] },
      { label: 'Amp', params: ['attack', 'decay', 'sustain', 'release'] },
      { label: 'Pitch env', params: ['pitchAmount', 'pitchTime'] },
      {
        label: 'Filter',
        params: ['filterType', 'cutoff', 'resonance', 'filterAmount', 'filterTime'],
      },
    ],
    params: {
      wave: {
        kind: 'enum',
        label: 'Wave',
        description: 'Oscillator waveform',
        options: ['sine', 'triangle', 'sawtooth', 'square'],
        default: 'sawtooth',
      },
      transpose: num({
        label: 'Transpose',
        description: 'Added to every note',
        unit: 'st',
        min: -36,
        max: 36,
        default: 0,
        step: 1,
        snap: 12,
        precision: 0,
        integer: true,
      }),
      detune: num({
        label: 'Detune',
        description: 'Fine tuning',
        unit: 'ct',
        min: -100,
        max: 100,
        default: 0,
        step: 1,
        snap: 10,
        precision: 0,
      }),
      noise: ratio('Noise', 'Mix from oscillator (0) to white noise (1)', 0),
      level: decibels('Level', 'Voice level before the effects', -36, 12, -3),
      attack: seconds('Attack', 'Time to full level', 0.001, 5, 0.003),
      decay: seconds('Decay', 'Time from full level to the sustain level', 0.001, 5, 0.2),
      sustain: ratio('Sustain', 'Level held while the note is on', 0.6),
      release: seconds('Release', 'Time to silence after the note ends', 0.001, 10, 0.15),
      pitchAmount: num({
        label: 'Amount',
        description: 'Pitch offset at the note start; it glides back to the note',
        unit: 'st',
        min: -60,
        max: 60,
        default: 0,
        step: 0.1,
        snap: 12,
        precision: 1,
      }),
      pitchTime: seconds('Time', 'Time of the pitch glide', 0.001, 5, 0.1),
      filterType,
      cutoff: cutoff(8000),
      resonance,
      filterAmount: num({
        label: 'Amount',
        description: 'Cutoff offset at the note start in octaves; it falls back to the cutoff',
        unit: 'oct',
        min: -8,
        max: 8,
        default: 0,
        step: 0.1,
        snap: 1,
        precision: 1,
      }),
      filterTime: seconds('Time', 'Time of the filter envelope', 0.001, 5, 0.2),
    },
  },
  filter: {
    role: 'effect',
    label: 'Filter',
    description: 'Filter for the whole track',
    groups: [{ label: '', params: ['type', 'cutoff', 'resonance'] }],
    params: { type: filterType, cutoff: cutoff(8000), resonance },
  },
  drive: {
    role: 'effect',
    label: 'Drive',
    description: 'Soft saturation',
    groups: [{ label: '', params: ['amount', 'output', 'mix'] }],
    params: {
      amount: decibels('Drive', 'Gain into the saturation', 0, 36, 12),
      output: decibels('Output', 'Level after the saturation', -24, 6, -6),
      mix: { ...ratio('Mix', 'Dry (0) to processed (1)', 1), automatable: true },
    },
  },
  delay: {
    role: 'effect',
    label: 'Delay',
    description: 'Feedback delay',
    groups: [{ label: '', params: ['time', 'feedback', 'tone', 'mix'] }],
    params: {
      time: seconds('Time', 'Delay time; it does not follow the tempo', 0.005, 2, 0.25),
      feedback: ratio('Feedback', 'Share fed back into the delay', 0.35, 0.95),
      tone: num({
        label: 'Tone',
        description: 'Low-pass in the feedback path',
        unit: 'Hz',
        min: 200,
        max: 20000,
        default: 6000,
        step: 10,
        snap: 1000,
        precision: 0,
        scale: 'log',
      }),
      mix: { ...ratio('Mix', 'Dry (0) to delayed (1)', 0.25), automatable: true },
    },
  },
  reverb: {
    role: 'effect',
    label: 'Reverb',
    description: 'Algorithmic room',
    groups: [{ label: '', params: ['decay', 'tone', 'mix'] }],
    params: {
      decay: seconds('Decay', 'Time to fall by 60 dB', 0.1, 10, 1.5),
      tone: num({
        label: 'Tone',
        description: 'Low-pass inside the room',
        unit: 'Hz',
        min: 200,
        max: 20000,
        default: 5000,
        step: 10,
        snap: 1000,
        precision: 0,
        scale: 'log',
      }),
      mix: { ...ratio('Mix', 'Dry (0) to room (1)', 0.2), automatable: true },
    },
  },
} as const satisfies Record<string, DeviceDef>;

export type DeviceType = keyof typeof DEVICES;
export const DEVICE_TYPES = Object.keys(DEVICES) as DeviceType[];
export type ParamValue = number | string;

export const deviceDef = (type: DeviceType): DeviceDef => DEVICES[type];

export const paramDef = (type: DeviceType, param: string): ParamDef | undefined => {
  const table = deviceDef(type).params;
  return Object.hasOwn(table, param) ? table[param] : undefined;
};

export const defaultParams = (type: DeviceType): Record<string, ParamValue> =>
  Object.fromEntries(Object.entries(deviceDef(type).params).map(([id, p]) => [id, p.default]));

/** Why `value` cannot be used for `def`, or null when it can. */
export function paramProblem(def: ParamDef, value: unknown): string | null {
  if (def.kind === 'enum')
    return typeof value === 'string' && def.options.includes(value)
      ? null
      : `must be one of ${def.options.join(', ')}`;
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'must be a finite number';
  if (value < def.min || value > def.max)
    return `must be between ${def.min} and ${def.max}${def.unit ? ` ${def.unit}` : ''}`;
  if (def.integer && !Number.isInteger(value)) return 'must be a whole number';
  return null;
}
