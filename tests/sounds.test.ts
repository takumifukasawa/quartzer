import { expect, it } from 'vitest';
import { createSounds, soundCommands, soundOf, soundParams } from '../src/editor/store/sounds.ts';
import type { SoundData, StoredSound } from '../src/platform/types.ts';
import { layerFileCommands, padCommands, readWav } from '../src/commands/wav-file.ts';
import { encodeWav } from '../src/engine/wav.ts';
import { defaultParams } from '../src/project/params.ts';
import type { Device } from '../src/project/schema.ts';
import { edit, project } from './helpers.ts';

const none = project();

const synth = (params = {}): Device => ({
  id: 'd',
  trackId: 't',
  type: 'synth',
  enabled: true,
  params: { ...defaultParams('synth'), ...params },
});
const disk = () => {
  const kept = new Map<string, StoredSound>();
  const files = new Map<string, SoundData>();
  return {
    list: async () => [...kept.values()],
    data: async (id: string) => files.get(id) ?? {},
    put: async (s: StoredSound, data: SoundData) => {
      kept.set(s.id, s);
      files.set(s.id, data);
    },
    remove: async (id: string) => void kept.delete(id),
  };
};

it('keeps, finds, replaces by name and forgets', async () => {
  const sounds = createSounds({ sounds: disk() });
  const list = () => sounds.store.get().sounds;
  expect(await sounds.save(' Buzz ', none, synth({ cutoff: 500 }))).toBe(true);
  expect(soundOf(list(), none, synth({ cutoff: 500 }))?.name).toBe('Buzz');
  expect(soundOf(list(), none, synth({ cutoff: 501 }))).toBeUndefined();
  await sounds.save('buzz', none, synth({ cutoff: 900 }));
  expect(list()).toHaveLength(1);
  expect(list()[0]!.params.cutoff).toBe(900);
  // the same name for another kind of instrument is another sound
  await sounds.save('Buzz', none, { ...synth(), type: 'drums', params: defaultParams('drums') });
  expect(list()).toHaveLength(2);
  await sounds.remove(list().find((s) => s.type === 'synth')!.id);
  expect(list().map((s) => s.type)).toEqual(['drums']);
});

it('a sound of another version fits: unknown and impossible settings are left out', () => {
  expect(
    soundParams({ type: 'synth', params: { cutoff: 700, sparkle: 1, wave: 'cube', attack: 99 } }),
  ).toEqual({ ...defaultParams('synth'), cutoff: 700 });
});

it('says when it cannot save', async () => {
  const full = async () => {
    throw new Error('The disk is full');
  };
  const sounds = createSounds({ sounds: { ...disk(), put: full } });
  expect(await sounds.save('Buzz', none, synth())).toBe(false);
  expect(sounds.store.get().error).toBe('The disk is full');
});

it('takes a kit with its WAV files to another project', async () => {
  const wav = (level: number) => {
    const x = new Float32Array(100).fill(level);
    return readWav(encodeWav(x, x, 48000));
  };
  const put = (piece: 'kick' | 'snare' | 'clap', level: number) =>
    padCommands(wav(level), piece, 'drums-kit', piece, `${piece}-${level}`);
  const kit = (p: typeof none) => p.devices.find((d) => d.id === 'drums-kit')!;
  const first = edit(project('loop'), ...put('kick', 0.5), ...put('snare', 0.2));
  const sounds = createSounds({ sounds: disk() });
  await sounds.save('Mine', first, kit(first));
  const [mine] = sounds.store.get().sounds;
  // the list stays small
  expect(JSON.stringify(mine).length).toBeLessThan(3000);
  const list = [mine!];
  expect(soundOf(list, first, kit(first))).toBe(mine);

  const other = edit(project('loop'), ...put('clap', 0.3), ...put('snare', 0.2));
  expect(soundOf(list, other, kit(other))).toBeUndefined();
  const commands = soundCommands(mine!, await sounds.data(mine!.id), other, kit(other));
  const now = edit(other, ...commands);
  expect(soundOf(list, now, kit(now))).toBe(mine);
  // the clap went, the same snare stayed as it was
  expect(Object.keys(kit(now).pads!).sort()).toEqual(['kick', 'snare']);
  expect(kit(now).pads!.snare).toBe('snare-0.2');
  expect(now.samples.map((s) => s.name).sort()).toEqual(['kick', 'snare']);
  expect(now.samples.find((s) => s.name === 'kick')!.data).toBe(first.samples[0]!.data);

  // layers come along, also where another one ends at the same velocity
  const layer = (level: number, id: string) =>
    layerFileCommands(wav(level), id, 'drums-kit', 'kick', 60, id);
  const layered = edit(first, ...layer(0.1, 'soft'));
  await sounds.save('Layered', layered, kit(layered));
  const two = sounds.store.get().sounds.find((s) => s.name === 'Layered')!;
  expect(soundOf([mine!, two], layered, kit(layered))).toBe(two);
  const others = edit(first, ...layer(0.7, 'other'));
  const files = await sounds.data(two.id);
  for (const from of [other, others]) {
    const after = edit(from, ...soundCommands(two, files, from, kit(from)));
    expect(soundOf([two], after, kit(after))).toBe(two);
    const back = edit(
      after,
      ...soundCommands(mine!, await sounds.data(mine!.id), after, kit(after)),
    );
    expect(kit(back)).not.toHaveProperty('layers');
    expect(back.samples).toHaveLength(2);
  }

  // one from before WAV files were kept leaves them alone
  const { files: _, ...old } = mine!;
  expect(kit(edit(other, ...soundCommands(old, {}, other, kit(other)))).pads).toEqual(
    kit(other).pads,
  );
});
