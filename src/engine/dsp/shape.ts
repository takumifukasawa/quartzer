export type Shape = 'clip' | 'fold' | 'sine' | 'rectify';

/** What a shape makes of one sample; -1..1 for any input. */
export function shapeSample(shape: Shape, x: number): number {
  switch (shape) {
    case 'clip':
      return Math.max(-1, Math.min(1, x));
    case 'fold': {
      // what goes beyond full level comes back, again and again
      const p = (x - 1) / 4;
      return Math.abs((p - Math.floor(p)) * 4 - 2) - 1;
    }
    case 'sine':
      return Math.sin((x * Math.PI) / 2);
    case 'rectify':
      return Math.min(1, Math.abs(x));
  }
}

/** `x` rounded to the steps that `bits` can tell apart; silence stays silence */
export const crush = (x: number, bits: number): number => {
  const steps = 2 ** (bits - 1);
  return Math.round(x * steps) / steps;
};

export type Movement = 'sine' | 'triangle' | 'square';
/** A cycle that begins at its highest point: 1 down to -1 and back. */
export function movement(shape: Movement, phase: number): number {
  const p = phase - Math.floor(phase);
  if (shape === 'square') return p < 0.5 ? 1 : -1;
  return shape === 'triangle' ? Math.abs(p * 4 - 2) - 1 : Math.cos(2 * Math.PI * p);
}
