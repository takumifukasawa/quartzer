export type Coefficients = { b0: number; b1: number; b2: number; a1: number; a2: number };
export type Band = 'lowshelf' | 'peak' | 'highshelf';

/** One band of an equaliser (Audio EQ Cookbook, R. Bristow-Johnson); gain in dB. */
export function band(
  type: Band,
  hz: number,
  q: number,
  db: number,
  sampleRate: number,
): Coefficients {
  const A = 10 ** (db / 40);
  const w = (2 * Math.PI * Math.min(hz, sampleRate * 0.45)) / sampleRate;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  if (type === 'peak') {
    const a0 = 1 + alpha / A;
    return {
      b0: (1 + alpha * A) / a0,
      b1: (-2 * cos) / a0,
      b2: (1 - alpha * A) / a0,
      a1: (-2 * cos) / a0,
      a2: (1 - alpha / A) / a0,
    };
  }
  // the high shelf is the low shelf mirrored
  const s = type === 'lowshelf' ? 1 : -1;
  const c = s * cos;
  const root = 2 * Math.sqrt(A) * alpha;
  const a0 = A + 1 + (A - 1) * c + root;
  return {
    b0: (A * (A + 1 - (A - 1) * c + root)) / a0,
    b1: (s * 2 * A * (A - 1 - (A + 1) * c)) / a0,
    b2: (A * (A + 1 - (A - 1) * c - root)) / a0,
    a1: (s * -2 * (A - 1 + (A + 1) * c)) / a0,
    a2: (A + 1 + (A - 1) * c - root) / a0,
  };
}

/** level in dB at `hz` */
export function bandDb(k: Coefficients, hz: number, sampleRate: number): number {
  const w = (2 * Math.PI * hz) / sampleRate;
  const size = (c0: number, c1: number, c2: number) =>
    Math.hypot(
      c0 + c1 * Math.cos(w) + c2 * Math.cos(2 * w),
      c1 * Math.sin(w) + c2 * Math.sin(2 * w),
    );
  return 20 * Math.log10(size(k.b0, k.b1, k.b2) / size(1, k.a1, k.a2));
}

export function createBiquad() {
  let s1 = 0;
  let s2 = 0;
  return (x: number, k: Coefficients): number => {
    const y = k.b0 * x + s1;
    s1 = k.b1 * x - k.a1 * y + s2;
    s2 = k.b2 * x - k.a2 * y;
    return y;
  };
}
