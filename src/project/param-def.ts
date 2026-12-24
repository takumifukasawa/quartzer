/** What a parameter and a device are, and the kinds of parameter that devices share. */
export type NumberParam = {
  kind: 'number';
  label: string;
  /** the label under a title that already says the rest */
  short?: string;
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
export type ParamValue = number | string;
export type ParamTable = Readonly<Record<string, ParamDef>>;

type NumberInput = Omit<NumberParam, 'kind' | 'precision' | 'step' | 'snap'> &
  Partial<Pick<NumberParam, 'precision' | 'step' | 'snap'>>;
export const num = (p: NumberInput): NumberParam => ({
  kind: 'number',
  precision: 2,
  step: 0.01,
  snap: 0.1,
  ...p,
});
export const seconds = (
  label: string,
  description: string,
  min: number,
  max: number,
  def: number,
) =>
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
export const decibels = (
  label: string,
  description: string,
  min: number,
  max: number,
  def: number,
) =>
  num({ label, description, unit: 'dB', min, max, default: def, step: 0.1, snap: 1, precision: 1 });
export const ratio = (label: string, description: string, def: number, max = 1) =>
  num({
    label,
    description,
    unit: '',
    min: 0,
    max,
    default: def,
    display: { factor: 100, unit: '%', precision: 0 },
  });
export const cutoff = (def: number): NumberParam =>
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
export const resonance: NumberParam = num({
  label: 'Resonance',
  description: 'Emphasis at the cutoff',
  unit: 'Q',
  min: 0.3,
  max: 20,
  default: 0.7,
  scale: 'log',
});
export const filterType: EnumParam = {
  kind: 'enum',
  label: 'Filter',
  description: 'Which side of the cutoff passes',
  options: ['lowpass', 'highpass', 'bandpass'],
  default: 'lowpass',
};

/** Dry to processed; every effect that has one can be automated. */
export const mix = (def: number, description = 'Dry (0) to processed (1)'): NumberParam => ({
  ...ratio('Mix', description, def),
  automatable: true,
});
export const hertz = (
  label: string,
  description: string,
  min: number,
  max: number,
  def: number,
): NumberParam =>
  num({
    label,
    description,
    unit: 'Hz',
    min,
    max,
    default: def,
    step: min < 10 ? 0.01 : 1,
    snap: min < 10 ? 0.1 : 100,
    precision: min < 10 ? 2 : 0,
    scale: 'log',
    automatable: true,
  });
/** the speed of a movement that repeats */
export const rate = (min: number, max: number, def: number): NumberParam => ({
  ...hertz(
    'Rate',
    'Cycles per second; while a loop plays it is rounded so that whole cycles fit the loop',
    min,
    max,
    def,
  ),
  automatable: false,
});
const NOTE_VALUES = [
  ...['1/1', '1/2D', '1/2', '1/2T', '1/4D', '1/4', '1/4T', '1/8D', '1/8', '1/8T'],
  ...['1/16D', '1/16', '1/16T', '1/32'],
];
/** Note values instead of a free time or rate; `tempo-sync.ts` turns them into one. */
export const syncTime: EnumParam = {
  kind: 'enum',
  label: 'Sync',
  description:
    'Sets the time to a note value at the tempo (D dotted, T triplet); off uses Time. One that is too long is halved until it fits',
  options: ['off', ...NOTE_VALUES],
  default: 'off',
};
export const syncRate: EnumParam = {
  kind: 'enum',
  label: 'Sync',
  description:
    'Sets one cycle to a note value at the tempo (D dotted, T triplet), starting on the beat; off uses Rate',
  options: ['off', '4/1', '2/1', ...NOTE_VALUES],
  default: 'off',
};
export const tone = (description: string, def: number): NumberParam => ({
  ...hertz('Tone', description, 200, 20000, def),
  step: 10,
  snap: 1000,
  automatable: false,
});

export type DeviceRole = 'instrument' | 'effect';
/** the order of the menu that adds a device */
export const CATEGORIES = [
  'Instrument',
  'Filter & EQ',
  'Dynamics',
  'Distortion',
  'Modulation',
  'Pitch',
  'Space',
  'Stereo',
] as const;
export type DeviceDef = {
  role: DeviceRole;
  category: (typeof CATEGORIES)[number];
  label: string;
  description: string;
  /** param ids per titled group, in display order */
  groups: readonly { label: string; params: readonly string[] }[];
  params: ParamTable;
};
