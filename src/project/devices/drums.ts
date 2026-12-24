import { decibels, type DeviceDef, num, type NumberParam } from '../param-def.ts';

/**
 * The sounds of a drum kit. `short` fits a piano key. `pitches` follow the General MIDI drum map;
 * the first is the usual one, the others are close relatives that play the same sound.
 */
export const DRUM_PIECES = [
  { id: 'kick', label: 'Kick', short: 'Kick', pitches: [36, 35] },
  { id: 'rim', label: 'Rim', short: 'Rim', pitches: [37] },
  { id: 'snare', label: 'Snare', short: 'Snare', pitches: [38, 40] },
  { id: 'clap', label: 'Clap', short: 'Clap', pitches: [39] },
  { id: 'closedHat', label: 'Closed hat', short: 'Hat', pitches: [42, 44] },
  { id: 'openHat', label: 'Open hat', short: 'Open', pitches: [46] },
  { id: 'lowTom', label: 'Low tom', short: 'Tom L', pitches: [41, 43] },
  { id: 'midTom', label: 'Mid tom', short: 'Tom M', pitches: [45, 47] },
  { id: 'highTom', label: 'High tom', short: 'Tom H', pitches: [48, 50] },
  { id: 'crash', label: 'Crash', short: 'Crash', pitches: [49, 52, 55, 57] },
  { id: 'ride', label: 'Ride', short: 'Ride', pitches: [51, 53, 59] },
  { id: 'cowbell', label: 'Cowbell', short: 'Bell', pitches: [56, 58] },
  { id: 'shaker', label: 'Shaker', short: 'Shake', pitches: [54, 69, 70, 82] },
] as const satisfies readonly {
  id: string;
  label: string;
  short: string;
  pitches: readonly number[];
}[];
export type DrumPiece = (typeof DRUM_PIECES)[number]['id'];
export const DRUM_KITS = ['808', '909', 'acoustic', 'lofi', 'console'] as const;
export type DrumKit = (typeof DRUM_KITS)[number];

const BY_PITCH = new Map<number, (typeof DRUM_PIECES)[number]>(
  DRUM_PIECES.flatMap((p) => p.pitches.map((pitch) => [pitch, p] as const)),
);
/** the sound a key plays, or undefined for a silent key */
export const drumAt = (pitch: number) => BY_PITCH.get(pitch);

const KNOBS = ['Tune', 'Decay', 'Tone', 'Level'] as const;
export const drumParam = (piece: DrumPiece, knob: (typeof KNOBS)[number]): string =>
  `${piece}${knob}`;

/** All of them leave the kit as it is at their default, so another kit keeps the changes. */
const knobsOf = (label: string): Record<(typeof KNOBS)[number], NumberParam> => ({
  Tune: num({
    label: `${label} tune`,
    short: 'Tune',
    description: `${label}: higher or lower than in the kit`,
    unit: 'st',
    min: -24,
    max: 24,
    default: 0,
    step: 0.1,
    snap: 1,
    precision: 1,
  }),
  Decay: num({
    label: `${label} decay`,
    short: 'Decay',
    description: `${label}: length as a multiple of the kit's`,
    unit: '×',
    min: 0.25,
    max: 4,
    default: 1,
    step: 0.01,
    snap: 0.25,
    scale: 'log',
  }),
  Tone: num({
    label: `${label} tone`,
    short: 'Tone',
    description: `${label}: darker (-) or brighter (+) than in the kit`,
    unit: '',
    min: -1,
    max: 1,
    default: 0,
    display: { factor: 100, unit: '%', precision: 0 },
  }),
  Level: {
    ...decibels(`${label} level`, `${label}: level within the kit`, -36, 12, 0),
    short: 'Level',
  },
});

export const DRUMS = {
  drums: {
    role: 'instrument',
    category: 'Instrument',
    label: 'Drums',
    description:
      'A drum kit made by synthesis: each key is another sound (C2 kick, D2 snare, F♯2 closed hat), after the General MIDI drum map. Notes play to their own end',
    groups: DRUM_PIECES.map(({ id, label }) => ({
      label,
      params: KNOBS.map((k) => drumParam(id, k)),
    })),
    params: {
      kit: {
        kind: 'enum',
        label: 'Kit',
        description: 'The set of sounds; the changes to single sounds stay',
        options: DRUM_KITS,
        default: '808',
      },
      ...Object.fromEntries(
        DRUM_PIECES.flatMap(({ id, label }) =>
          Object.entries(knobsOf(label)).map(([k, def]) => [`${id}${k}`, def]),
        ),
      ),
    },
  },
} as const satisfies Record<string, DeviceDef>;
