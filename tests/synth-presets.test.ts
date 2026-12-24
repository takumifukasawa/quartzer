import { expect, it, test } from 'vitest';
import {
  presetOf,
  presetParams,
  presetPitch,
  SYNTH_PRESET_IDS,
  SYNTH_PRESETS,
} from '../src/commands/synth-presets.ts';
import { analyze } from '../src/engine/analyze.ts';
import { compile } from '../src/engine/compile.ts';
import { render } from '../src/engine/render.ts';
import { defaultParams, paramDef, paramProblem } from '../src/project/params.ts';
import { edit, project } from './helpers.ts';

const SR = 48000;

test.each(SYNTH_PRESET_IDS)('preset %s: valid, heard, as loud as the others', (preset) => {
  for (const [k, v] of Object.entries(SYNTH_PRESETS[preset].params))
    expect(paramProblem(paramDef('synth', k)!, v)).toBeNull();
  const p = edit(
    project('one-shot'),
    { op: 'clip.update', clipId: 'sfx-1', duration: 3 },
    { op: 'device.applyPreset', deviceId: 'sfx-synth', preset },
    {
      op: 'note.add',
      clipId: 'sfx-1',
      pitch: presetPitch(preset),
      start: 0,
      duration: 1.5,
      velocity: 100,
    },
  );
  expect(presetOf(p.devices[0]!.params)).toBe(preset);
  const [f] = render({ plan: compile(p), sampleRate: SR, start: 0, end: 3, mode: 'one-shot' });
  const a = analyze(f!.left, f!.right, SR);
  expect(a.nonFinite).toBe(0);
  expect(a.peakDb).toBeLessThan(-4);
  if (preset === 'init') return;
  expect(a.loudestDb).toBeGreaterThan(-21);
  expect(a.loudestDb).toBeLessThan(-16);
});

it('a preset replaces every knob, but not the rest of the track', () => {
  const before = edit(
    project('loop'),
    { op: 'device.update', deviceId: 'bass-synth', params: { noise: 0.8, resonance: 9 } },
    { op: 'device.add', id: 'fx', trackId: 'bass', type: 'delay' },
    { op: 'device.applyPreset', deviceId: 'bass-synth', preset: 'subBass' },
  );
  const synth = before.devices.find((d) => d.id === 'bass-synth')!;
  expect(synth.params).toEqual(presetParams('subBass'));
  expect(synth.params.noise).toBe(defaultParams('synth').noise);
  expect(before.devices.some((d) => d.id === 'fx')).toBe(true);
  expect(presetOf({ ...synth.params, cutoff: 300 })).toBeNull();
});

it('only a synth has presets', () => {
  expect(() =>
    edit(project('loop'), { op: 'device.applyPreset', deviceId: 'drums-kit', preset: 'organ' }),
  ).toThrow('only a synth');
});
