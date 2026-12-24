import { expect, test } from 'vitest';
import { applyBatch } from '../src/commands/batch.ts';
import { filterDb } from '../src/editor/bottom/curve-tools.ts';
import { deviceCurve, graphOf } from '../src/editor/bottom/device-curves.ts';
import { fromPosition, toPosition } from '../src/editor/kit/scale.ts';
import { createFilter, type FilterType } from '../src/engine/dsp/filter.ts';
import { DEVICES, deviceDef, DEVICE_TYPES, type NumberParam } from '../src/project/params.ts';
import { project } from './helpers.ts';

test.each([
  ['lowpass', 1000, 0.7, 500],
  ['lowpass', 1000, 6, 1000],
  ['lowpass', 1000, 0.7, 4000],
  ['highpass', 2000, 1, 500],
  ['bandpass', 800, 3, 1200],
] as const)('the drawn %s at %d Hz is what the filter does', (type, cutoff, q, hz) => {
  const rate = 48000;
  const filter = createFilter(rate);
  filter.set(type as FilterType, cutoff, q);
  let peak = 0;
  for (let i = 0; i < rate; i++) {
    const y = filter.next(Math.sin((2 * Math.PI * hz * i) / rate));
    if (i > rate / 2) peak = Math.max(peak, Math.abs(y));
  }
  expect(Math.abs(20 * Math.log10(peak) - filterDb(type, cutoff, q, hz))).toBeLessThan(0.5);
});

test('every device has a graph that stays inside its box, at the ends of every range too', () => {
  const p = project('one-shot');
  for (const type of DEVICE_TYPES) {
    const params = DEVICES[type].params as Record<string, { kind: string } & NumberParam>;
    for (const end of ['min', 'default', 'max'] as const) {
      const values = Object.fromEntries(
        Object.entries(params).map(([id, d]) => [id, d.kind === 'number' ? d[end] : d.default]),
      );
      const device = { ...p.devices[0]!, type, params: values };
      for (const g of deviceDef(type).groups) {
        const graph = graphOf(device, g.params[0]!);
        expect(graph).not.toBeNull();
        for (const [x, y] of deviceCurve(graph!, device)) {
          expect(x >= 0 && x <= 1.0001 && y >= -0.0001 && y <= 1.0001).toBe(true);
        }
      }
    }
  }
});

test('a knob position gives a value that commands accept, and leads back to it', () => {
  for (const type of DEVICE_TYPES)
    for (const def of Object.values(DEVICES[type].params) as NumberParam[]) {
      if (def.kind !== 'number') continue;
      expect(fromPosition(def, 0)).toBe(def.min);
      expect(fromPosition(def, 1)).toBe(def.max);
      const v = fromPosition(def, 0.6);
      // whole numbers cannot be closer than half a step
      const coarse = def.integer ? 0.5 / (def.max - def.min) : 0;
      expect(Math.abs(toPosition(def, v) - 0.6)).toBeLessThan(Math.max(0.02, coarse + 1e-9));
    }
  const p = project('one-shot');
  const cutoff = fromPosition(DEVICES.synth.params.cutoff, 0.437);
  const r = applyBatch(p, {
    expectedRevision: p.revision,
    commands: [{ op: 'device.update', deviceId: 'sfx-synth', params: { cutoff } }],
  });
  expect(r.ok).toBe(true);
});
