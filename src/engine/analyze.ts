import { gainToDb } from './dsp/math.ts';

export type Analysis = {
  frames: number;
  seconds: number;
  /** highest sample, dBFS (-Infinity for silence) */
  peakDb: number;
  /** level of the loudest 50 ms, dB: what a short sound is heard as */
  loudestDb: number;
  /** average level, dB */
  rmsDb: number;
  /** samples above full scale; they are cut off in the file */
  clipped: number;
  nonFinite: number;
  silent: boolean;
  /** step from the last sample to the first, 0..2; large for a loop that clicks */
  seam: number;
};

export function analyze(left: Float32Array, right: Float32Array, sampleRate: number): Analysis {
  const frames = left.length;
  const window = Math.max(1, Math.round(sampleRate * 0.05));
  let peak = 0;
  let clipped = 0;
  let nonFinite = 0;
  let total = 0;
  let loudest = 0;
  let sum = 0;
  for (let i = 0; i < frames; i++) {
    const a = left[i] as number;
    const b = right[i] as number;
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      nonFinite += 1;
      continue;
    }
    const high = Math.max(Math.abs(a), Math.abs(b));
    peak = Math.max(peak, high);
    if (high > 1) clipped += 1;
    const power = (a * a + b * b) / 2;
    total += power;
    sum += power;
    if ((i + 1) % window === 0 || i === frames - 1) {
      loudest = Math.max(loudest, sum / window);
      sum = 0;
    }
  }
  const last = frames - 1;
  return {
    frames,
    seconds: frames / sampleRate,
    peakDb: gainToDb(peak),
    loudestDb: gainToDb(Math.sqrt(loudest)),
    rmsDb: gainToDb(Math.sqrt(total / Math.max(1, frames))),
    clipped,
    nonFinite,
    silent: peak < 0.00001,
    seam: frames
      ? Math.max(
          Math.abs((left[0] as number) - (left[last] as number)),
          Math.abs((right[0] as number) - (right[last] as number)),
        )
      : 0,
  };
}

/** What a person should know before using the file. */
export function warnings(a: Analysis): string[] {
  const out: string[] = [];
  if (a.nonFinite) out.push(`${a.nonFinite} broken samples`);
  if (a.silent) out.push('Silent');
  if (a.clipped) out.push(`Clips: peak +${a.peakDb.toFixed(1)} dBFS, ${a.clipped} samples cut off`);
  return out;
}
