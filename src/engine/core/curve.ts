import type { CurvePoint } from './plan.ts';

/**
 * The value of a curve at `time`: the first value before it, the last after it. `log` interpolates
 * by ratio (Hz); dB values are already logarithmic. With several points at one time the last wins.
 */
export function curveValue(points: readonly CurvePoint[], time: number, log = false): number {
  let lo = 0;
  let hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((points[mid] as CurvePoint).time <= time) lo = mid + 1;
    else hi = mid;
  }
  const next = points[lo];
  const prev = points[lo - 1];
  if (!prev) return next ? next.value : 0;
  if (!next || prev.hold) return prev.value;
  const f = (time - prev.time) / (next.time - prev.time);
  return log
    ? prev.value * (next.value / prev.value) ** f
    : prev.value + (next.value - prev.value) * f;
}
