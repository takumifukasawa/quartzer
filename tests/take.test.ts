import { expect, it } from 'vitest';
import { createCollector, trimTake } from '../src/editor/record/take.ts';

const RATE = 1000;

it('collects the pieces in order, one channel for both sides, up to a minute', () => {
  const c = createCollector(RATE);
  expect(c.add([Float32Array.of(1, 2), Float32Array.of(3, 4)])).toBe(true);
  expect(c.add([Float32Array.of(5)])).toBe(true);
  expect(c.take()).toEqual({
    left: Float32Array.of(1, 2, 5),
    right: Float32Array.of(3, 4, 5),
    rate: RATE,
  });
  expect(c.add([new Float32Array(60 * RATE)])).toBe(false);
  expect(c.seconds()).toBe(60);
  expect(c.take().left).toHaveLength(60 * RATE);
});

it('cuts the silence at both ends, with a little room', () => {
  const left = new Float32Array(2000);
  const right = new Float32Array(2000);
  left[500] = 0.5;
  right[900] = -0.1;
  const t = trimTake({ left, right, rate: RATE });
  expect(t.left).toHaveLength(10 + 401 + 100);
  expect(t.left[10]).toBe(0.5);
  const silent = { left: new Float32Array(9), right: new Float32Array(9), rate: RATE };
  expect(trimTake(silent)).toBe(silent);
});
