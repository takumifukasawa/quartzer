import { z } from 'zod';
import { DRUM_PIECES } from './devices/drums.ts';
import { beatRules } from './beat-rules.ts';
import {
  DEVICE_TYPES,
  MASTER_GAIN,
  type NumberParam,
  type DeviceType,
  TEMPO_BPM,
  TRACK_PARAMS,
} from './params.ts';

/** The saved project. Plain JSON; ticks are integers at 960 PPQ, sound times are seconds. */
export const SCHEMA_VERSION = 4;
export const TRACK_COLORS = 8;
/** ten minutes at 300 BPM is 2,880,000 ticks; this bounds every position in the file */
export const MAX_TICKS = 10_000_000;
/** the longest one-shot clip, seconds */
export const MAX_CLIP_SECONDS = 600;

export const zNumber = (p: NumberParam) =>
  (p.integer ? z.number().int() : z.number())
    .min(p.min)
    .max(p.max)
    .describe(p.description)
    .meta({ unit: p.unit });

export const zId = z
  .string()
  .regex(/^[A-Za-z0-9_.:-]{1,64}$/, 'an id is 1 to 64 letters, digits or _ . : -')
  .describe('Stable id');
export const zName = z.string().trim().min(1).max(80);
export const zTick = z
  .number()
  .int()
  .min(0)
  .max(MAX_TICKS)
  .describe('Position in ticks, 960 per quarter note')
  .meta({ unit: 'ticks' });
export const zSeed = z.number().int().min(0).max(0xffffffff).describe('Random seed');
export const zPitch = z
  .number()
  .int()
  .min(0)
  .max(127)
  .describe('MIDI note number, 60 is C4')
  .meta({ unit: 'MIDI note' });
export const zVelocity = z.number().int().min(1).max(127).meta({ unit: 'MIDI velocity' });
export const zTimeBase = z
  .enum(['ticks', 'seconds'])
  .describe(
    'Unit of the clip duration and its notes: ticks follow the tempo (music), seconds do not (SFX)',
  );
export const zClipTime = z
  .number()
  .min(0)
  .max(MAX_TICKS)
  .describe("In the clip's time base: whole ticks, or seconds")
  .meta({ unit: 'clip time base' });

export const zNote = z.strictObject({
  id: zId,
  pitch: zPitch,
  start: zClipTime,
  duration: zClipTime,
  velocity: zVelocity,
  /** generators leave a locked note as it is */
  locked: z.boolean().optional().describe('Generators leave a locked note as it is'),
});
export type Note = z.infer<typeof zNote>;

export const zClip = z.strictObject({
  id: zId,
  trackId: zId,
  name: zName,
  start: zTick,
  timeBase: zTimeBase,
  duration: zClipTime,
  notes: z.array(zNote).max(20000),
});
export type Clip = z.infer<typeof zClip>;
export type TimeBase = Clip['timeBase'];

export const zTrack = z.strictObject({
  id: zId,
  name: zName,
  color: z
    .number()
    .int()
    .min(0)
    .max(TRACK_COLORS - 1),
  mute: z.boolean(),
  solo: z.boolean(),
  gain: zNumber(TRACK_PARAMS.gain),
  pan: zNumber(TRACK_PARAMS.pan),
});
export type Track = z.infer<typeof zTrack>;

export const zDeviceType = z.enum(DEVICE_TYPES as [DeviceType, ...DeviceType[]]);
export const zParamValues = z
  .record(z.string(), z.union([z.number(), z.string()]))
  .describe('Parameter id to value; see `devices` in the catalogue for ids, units and ranges');
export const zDrumPiece = z.enum(DRUM_PIECES.map((p) => p.id));
/** Another recorded sound for softer notes: it plays up to the velocity `upTo`. */
export const zLayer = z.strictObject({
  piece: zDrumPiece.optional().describe('The pad of a drum kit; none for a sampler'),
  upTo: z.number().int().min(1).max(126),
  sampleId: zId,
});
export type Layer = z.infer<typeof zLayer>;
/** A device's place in the chain is its place in `devices` among the devices of its track. */
export const zDevice = z.strictObject({
  id: zId,
  trackId: zId,
  type: zDeviceType,
  enabled: z.boolean(),
  params: zParamValues,
  sampleId: zId.optional().describe('The sound of a sampler'),
  pads: z
    .partialRecord(zDrumPiece, zId)
    .optional()
    .describe('Recorded sounds that take the place of single sounds of a drum kit'),
  layers: z
    .array(zLayer)
    .max(128)
    .optional()
    .describe('Sounds for softer notes; louder ones play `sampleId` or the pad'),
});
export type Device = z.infer<typeof zDevice>;

export const zTarget = z
  .discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('track'), param: z.enum(['gain', 'pan']) }),
    z.strictObject({ kind: z.literal('device'), deviceId: zId, param: z.string() }),
  ])
  .describe('The automated parameter: of the track itself or of one of its devices');
export type AutomationTarget = z.infer<typeof zTarget>;
export const zCurve = z
  .enum(['linear', 'hold'])
  .describe('How the value moves to the next point (linear in dB / octaves for dB / Hz)');
export const zPoint = z.strictObject({ id: zId, tick: zTick, value: z.number(), curve: zCurve });
export type AutomationPoint = z.infer<typeof zPoint>;
export const zLane = z.strictObject({
  id: zId,
  trackId: zId,
  target: zTarget,
  enabled: z.boolean(),
  points: z.array(zPoint).max(20000),
});
export type AutomationLane = z.infer<typeof zLane>;

/* ---- generators: the rules. What they produce is computed, never stored here ---- */

const int = (min: number, max: number, unit: string, description: string) =>
  z.number().int().min(min).max(max).describe(description).meta({ unit });

export const zVariationItem = z.strictObject({
  deviceId: zId,
  param: z.string(),
  min: z.number(),
  max: z.number(),
  locked: z.boolean().describe('Keeps the current device value in every candidate'),
});
export type VariationItem = z.infer<typeof zVariationItem>;
export const zVariationValue = z.strictObject({
  deviceId: zId,
  param: z.string(),
  value: z.number(),
});
export type VariationValue = z.infer<typeof zVariationValue>;
export const zSavedCandidate = z.strictObject({
  id: zId,
  name: zName,
  seed: zSeed,
  candidate: z.number().int().min(0),
  values: z.array(zVariationValue),
});
export type SavedCandidate = z.infer<typeof zSavedCandidate>;

export const zVariation = z.strictObject({
  id: zId,
  type: z.literal('variation'),
  algorithmVersion: z.literal(1),
  trackId: zId,
  seed: zSeed,
  items: z.array(zVariationItem),
  saved: z.array(zSavedCandidate),
});
export type VariationGenerator = z.infer<typeof zVariation>;

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  'major pentatonic': [0, 2, 4, 7, 9],
  'minor pentatonic': [0, 3, 5, 7, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
} as const;
export type ScaleName = keyof typeof SCALES;
const SCALE_NAMES = Object.keys(SCALES) as [ScaleName, ...ScaleName[]];

/** A copied rule draws the random numbers of its original, so the copy sounds the same. */
export const zStream = zId.describe(
  'Id of the generator whose random numbers are used, set on copies; without it the own id',
);

export const patternRules = {
  scale: z.enum(SCALE_NAMES).describe('Scale the pitches come from'),
  root: zPitch.describe('Lowest pitch and root of the scale'),
  range: int(1, 28, 'scale steps', 'How many scale steps above the root may be used'),
  step: int(30, 3840, 'ticks', 'Grid of the generated notes'),
  density: z.number().min(0).max(1).describe('Chance of a note at each step'),
  gate: z.number().min(0.05).max(4).describe('Note length as a share of the step'),
  velocityMin: zVelocity,
  velocityMax: zVelocity,
  excluded: z
    .array(z.number().int().min(0))
    .max(20000)
    .describe('Step numbers that stay silent (deleted by hand)'),
};
export const zPattern = z.strictObject({
  id: zId,
  type: z.literal('pattern'),
  algorithmVersion: z.literal(1),
  clipId: zId,
  enabled: z.boolean(),
  seed: zSeed,
  stream: zStream.optional(),
  ...patternRules,
});
export type PatternGenerator = z.infer<typeof zPattern>;

export const humanizeRules = {
  velocity: int(0, 64, 'MIDI velocity', 'Largest random velocity change, up or down'),
  timing: int(0, 120, 'ticks', 'Largest random timing change, early or late'),
  accentEvery: int(0, 16, 'sixteenths', 'Accent every n sixteenths from the clip start, 0 is off'),
  accentAmount: int(0, 64, 'MIDI velocity', 'Velocity added on the accents'),
  swing: z.number().min(0).max(0.75).describe('Delay of every second sixteenth, as its share'),
};
export const zHumanize = z.strictObject({
  id: zId,
  type: z.literal('humanize'),
  algorithmVersion: z.literal(1),
  clipId: zId,
  enabled: z.boolean(),
  seed: zSeed,
  stream: zStream.optional(),
  ...humanizeRules,
});
export type HumanizeGenerator = z.infer<typeof zHumanize>;

export const zBeat = z.strictObject({
  id: zId,
  type: z.literal('beat'),
  algorithmVersion: z.literal(1),
  clipId: zId,
  enabled: z.boolean(),
  seed: zSeed,
  stream: zStream.optional(),
  ...beatRules,
});
export type BeatGenerator = z.infer<typeof zBeat>;

export const zGenerator = z.discriminatedUnion('type', [zVariation, zPattern, zHumanize, zBeat]);
export type Generator = z.infer<typeof zGenerator>;
export type GeneratorType = Generator['type'];

/** A recorded sound that samplers play. */
export const zSample = z.strictObject({
  id: zId,
  name: zName,
  rate: z.number().int().min(8000).max(192000).describe('Frames per second').meta({ unit: 'Hz' }),
  channels: z.union([z.literal(1), z.literal(2)]),
  frames: z.number().int().min(1).describe('Length in frames; at most 60 seconds'),
  data: z.string().describe('Base64 of 16-bit little-endian PCM, channels interleaved'),
});
export type Sample = z.infer<typeof zSample>;

export const zProject = z.strictObject({
  format: z.literal('quartzer'),
  schemaVersion: z.literal(SCHEMA_VERSION),
  id: zId,
  name: zName,
  /** goes up by one with every applied batch, undo and redo; never down */
  revision: z.number().int().min(0),
  seed: zSeed,
  tempo: z.strictObject({ bpm: zNumber(TEMPO_BPM) }),
  loop: z.strictObject({ enabled: z.boolean(), start: zTick, end: zTick }),
  master: z.strictObject({ gain: zNumber(MASTER_GAIN) }),
  tracks: z.array(zTrack).max(128),
  clips: z.array(zClip).max(5000),
  devices: z.array(zDevice).max(1024),
  automation: z.array(zLane).max(1024),
  generators: z.array(zGenerator).max(5000),
  samples: z.array(zSample).max(128),
});
export type Project = z.infer<typeof zProject>;
