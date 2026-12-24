import { describe, expect, it } from 'vitest';
import { compile } from '../src/engine/compile.ts';
import { createEngine } from '../src/engine/core/engine.ts';
import { syncRate, syncTime } from '../src/project/param-def.ts';
import { defaultParams, DEVICE_TYPES, type DeviceType, deviceDef } from '../src/project/params.ts';
import { syncedParams, syncTarget } from '../src/project/tempo-sync.ts';
import { parseProject } from '../src/project/validate.ts';
import { edit, project } from './helpers.ts';

const SR = 48000;
const synced = (type: DeviceType, sync: string, bpm: number) => {
  const params = { ...defaultParams(type), sync };
  return syncedParams(type, params, bpm)[syncTarget(type, params)!] as number;
};

describe('note values', () => {
  it('become a time or a rate at the tempo', () => {
    expect(synced('delay', '1/4', 120)).toBeCloseTo(0.5, 9);
    expect(synced('delay', '1/8D', 100)).toBeCloseTo(0.45, 9);
    expect(synced('pingpong', '1/8T', 120)).toBeCloseTo(1 / 6, 9);
    expect(synced('tremolo', '1/8', 120)).toBeCloseTo(4, 9);
    expect(synced('autofilter', '4/1', 120)).toBeCloseTo(0.125, 9);
  });
  it('stay on the beat and in range at every tempo', () => {
    for (const type of DEVICE_TYPES) {
      const def = deviceDef(type).params.sync;
      if (def?.kind !== 'enum') continue;
      for (const bpm of [20, 93.5, 300])
        for (const sync of def.options.slice(1)) {
          const target = deviceDef(type).params[syncTarget(type, { sync })!]!;
          if (target.kind !== 'number') throw new Error('a number');
          const v = synced(type, sync, bpm);
          expect(v).toBeGreaterThanOrEqual(target.min);
          expect(v).toBeLessThanOrEqual(target.max);
        }
    }
    // 1/1 at 20 BPM is 12 s: halved three times
    expect(synced('delay', '1/1', 20)).toBeCloseTo(1.5, 9);
  });
  it('every note value on offer is known', () => {
    for (const o of [...syncTime.options, ...syncRate.options])
      expect(syncTarget('delay', { sync: o })).toBe(o === 'off' ? null : 'time');
  });
});

/** a steady tone on the lead with a synced tremolo */
const pulsing = (sync: string) =>
  edit(
    project('loop'),
    {
      op: 'device.update',
      deviceId: 'lead-synth',
      params: { wave: 'sine', attack: 0.001, sustain: 1, cutoff: 20000 },
    },
    { op: 'device.add', id: 'trem', trackId: 'lead', type: 'tremolo', params: { sync, depth: 1 } },
    {
      op: 'note.add',
      clipId: 'lead-1',
      pitch: 96,
      start: 0,
      duration: 7680,
      velocity: 127,
    },
  );
/** how loud 10 ms around `seconds` after the start are */
function levels(from: number, at: number[], sync = '1/4') {
  const engine = createEngine(SR);
  engine.setPlan(compile(pulsing(sync)));
  // held by hand, so that it sounds wherever playback starts
  engine.play({ from, loop: { start: 0, end: 4 } });
  engine.noteOn('lead', 96, 127);
  const l = new Float32Array(SR * 3);
  const r = new Float32Array(SR * 3);
  for (let i = 0; i < l.length; i += 128) engine.process(l, r, i, 128);
  return at.map((s) => {
    const mid = Math.round(s * SR);
    return l.subarray(mid - 240, mid + 240).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  });
}

it('a movement is on the beat wherever playback starts', () => {
  // a tremolo is loudest on the beat and silent half a cycle later
  const [loud, quiet] = levels(0, [1, 1.25]);
  expect(loud).toBeGreaterThan(quiet! * 10);
  // from 0.2 s the same places come 0.2 s earlier
  const [loud2, quiet2] = levels(0.2, [0.8, 1.05]);
  expect(loud2).toBeGreaterThan(quiet2! * 10);
});

it('moves on without playback, for a note played by hand', () => {
  const engine = createEngine(SR);
  engine.setPlan(compile(pulsing('1/4')));
  engine.noteOn('lead', 96, 127);
  const l = new Float32Array(SR * 2);
  for (let i = 0; i < l.length; i += 128) engine.process(l, new Float32Array(l.length), i, 128);
  const window = (s: number) =>
    l.subarray(s * SR, s * SR + 480).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const all = Array.from({ length: 50 }, (_, i) => window(1 + i / 100));
  expect(Math.max(...all)).toBeGreaterThan(Math.min(...all) * 10);
});

it('a file from before sync opens with it off, and sounds the same', () => {
  const p = edit(project('loop'), { op: 'device.add', id: 'd', trackId: 'lead', type: 'delay' });
  const old = JSON.parse(JSON.stringify({ ...p, schemaVersion: 1 }));
  for (const d of old.devices) delete d.params.sync;
  expect(parseProject(JSON.stringify(old))).toEqual({ ok: true, value: p });
  expect(compile(p).tracks[0]!.effects[0]!.params.time).toBe(0.25);
});
