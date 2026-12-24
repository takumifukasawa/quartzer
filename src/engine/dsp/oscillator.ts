export type Wave = 'sine' | 'triangle' | 'sawtooth' | 'square';

/** Rounds the step of a saw or square over one sample on each side, which keeps aliasing low. */
function polyBlep(phase: number, inc: number): number {
  if (phase < inc) {
    const t = phase / inc;
    return t + t - t * t - 1;
  }
  if (phase > 1 - inc) {
    const t = (phase - 1) / inc;
    return t * t + t + t + 1;
  }
  return 0;
}

/** One sample at `phase` (0..1), `inc` cycles per sample. Every wave starts at or near zero. */
export function waveSample(wave: Wave, phase: number, inc: number): number {
  switch (wave) {
    case 'sine':
      return Math.sin(phase * 2 * Math.PI);
    case 'triangle': {
      const p = phase + 0.25 >= 1 ? phase - 0.75 : phase + 0.25;
      return p < 0.5 ? 4 * p - 1 : 3 - 4 * p;
    }
    case 'sawtooth': {
      const p = phase + 0.5 >= 1 ? phase - 0.5 : phase + 0.5;
      return 2 * p - 1 - polyBlep(p, inc);
    }
    case 'square': {
      const opposite = phase + 0.5 >= 1 ? phase - 0.5 : phase + 0.5;
      return (phase < 0.5 ? 1 : -1) + polyBlep(phase, inc) - polyBlep(opposite, inc);
    }
  }
}

/** White noise in -1..1 from a seed (xorshift32). */
export function createNoise(seed: number): () => number {
  let s = seed | 0 || 0x9e3779b9;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return s / 2147483648;
  };
}
