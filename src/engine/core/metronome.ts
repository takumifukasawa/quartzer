import { BEATS_PER_BAR } from '../../project/time.ts';

const SECONDS = 0.05;
const LEVEL = 0.35;

/** A short tick on every beat, higher on the first of a bar. Not part of the mix or of exports. */
export type Metronome = {
  /** Strikes when `frame` of the song is a beat, and says how far the next beat is. */
  at: (frame: number, bpm: number) => number;
  mixInto: (l: Float32Array, r: Float32Array, at: number, n: number) => void;
  reset: () => void;
};

export const framesPerBeat = (bpm: number, sampleRate: number): number => (60 / bpm) * sampleRate;

export function createMetronome(sampleRate: number): Metronome {
  const length = Math.round(SECONDS * sampleRate);
  let left = 0;
  let hz = 0;
  return {
    at: (frame, bpm) => {
      const per = framesPerBeat(bpm, sampleRate);
      // beats fall on whole frames, rounded as the notes are
      let beat = Math.floor(frame / per);
      while (Math.round(beat * per) < frame) beat += 1;
      if (Math.round(beat * per) === frame) {
        left = length;
        // also right before the start of the song, where the count is negative
        hz = beat % BEATS_PER_BAR === 0 ? 1760 : 1175;
        beat += 1;
      }
      return Math.round(beat * per) - frame;
    },
    mixInto: (l, r, at, n) => {
      for (let i = 0; i < n && left > 0; i++, left--) {
        const t = length - left;
        const x = Math.sin((2 * Math.PI * hz * t) / sampleRate) * LEVEL * (left / length) ** 3;
        l[at + i] = (l[at + i] as number) + x;
        r[at + i] = (r[at + i] as number) + x;
      }
    },
    reset: () => {
      left = 0;
    },
  };
}
