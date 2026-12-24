export type FilterType = 'lowpass' | 'highpass' | 'bandpass';

export type Filter = {
  set: (type: FilterType, hz: number, q: number) => void;
  next: (x: number) => number;
};

/** State-variable filter (trapezoidal integration): stable while the cutoff moves fast. */
export function createFilter(sampleRate: number): Filter {
  let type: FilterType = 'lowpass';
  let k = 1;
  let a1 = 0;
  let a2 = 0;
  let a3 = 0;
  let s1 = 0;
  let s2 = 0;
  return {
    set: (nextType, hz, q) => {
      type = nextType;
      const f = Math.min(sampleRate * 0.45, Math.max(10, hz));
      const g = Math.tan((Math.PI * f) / sampleRate);
      k = 1 / Math.max(0.1, q);
      a1 = 1 / (1 + g * (g + k));
      a2 = g * a1;
      a3 = g * a2;
    },
    next: (x) => {
      const v3 = x - s2;
      const band = a1 * s1 + a2 * v3;
      const low = s2 + a2 * s1 + a3 * v3;
      s1 = 2 * band - s1;
      s2 = 2 * low - s2;
      if (type === 'lowpass') return low;
      if (type === 'bandpass') return k * band;
      return x - k * band - low;
    },
  };
}

/** Seconds until a filter that is no longer fed has fallen by 80 dB; a sharp, low one rings long. */
export const filterTail = (hz: number, q: number): number =>
  Math.max(0.1, ((Math.log(1e4) + Math.log(Math.max(1, q))) * q) / (Math.PI * Math.max(10, hz)));

/** One-pole low-pass coefficient for `hz`. */
export const onePole = (hz: number, sampleRate: number): number =>
  1 - Math.exp((-2 * Math.PI * Math.min(hz, sampleRate * 0.45)) / sampleRate);
