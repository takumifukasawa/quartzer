/**
 * What the engine plays: the project with rules resolved and times in seconds. Plain data, so it
 * can be posted to the audio thread and the engine needs nothing of the project model.
 */
export type CurvePoint = { time: number; value: number; hold: boolean };
export type Curves = Readonly<Record<string, readonly CurvePoint[]>>;
export type PlanParams = Readonly<Record<string, number | string>>;

/** 16-bit samples, channels interleaved */
export type PlanSample = {
  id: string;
  rate: number;
  channels: 1 | 2;
  frames: number;
  data: Int16Array;
};

/** Recorded sounds of an instrument: the one of a sampler is `main`, those of drums by piece. */
export type PlanSounds = Readonly<Record<string, PlanSample>>;

export type PlanDevice = {
  id: string;
  type: string;
  enabled: boolean;
  params: PlanParams;
  /** automated parameters; they replace the value in `params` */
  curves: Curves;
  /** parameters whose curves run by ratio (Hz, times) */
  logCurves: readonly string[];
  sounds?: PlanSounds;
};
export type PlanEvent = {
  /** clip and note: the same note after an edit keeps its key */
  key: string;
  clipId: string;
  start: number;
  duration: number;
  pitch: number;
  velocity: number;
  noiseSeed: number;
};
export type PlanTrack = {
  id: string;
  /** dB */
  gain: number;
  pan: number;
  curves: Curves;
  /** false when muted, or when another track is soloed */
  audible: boolean;
  instrument: PlanDevice | null;
  effects: PlanDevice[];
  events: PlanEvent[];
};
export type Plan = {
  bpm: number;
  /** dB */
  masterGain: number;
  tracks: PlanTrack[];
};
