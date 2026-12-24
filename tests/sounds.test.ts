import { expect, it } from 'vitest';
import { createSounds, soundOf, soundParams } from '../src/editor/store/sounds.ts';
import type { StoredSound } from '../src/platform/types.ts';
import { defaultParams } from '../src/project/params.ts';
import type { Device } from '../src/project/schema.ts';

const synth = (params = {}): Device => ({
  id: 'd',
  trackId: 't',
  type: 'synth',
  enabled: true,
  params: { ...defaultParams('synth'), ...params },
});
const disk = () => {
  const kept = new Map<string, StoredSound>();
  return {
    list: async () => [...kept.values()],
    put: async (s: StoredSound) => void kept.set(s.id, s),
    remove: async (id: string) => void kept.delete(id),
  };
};

it('keeps, finds, replaces by name and forgets', async () => {
  const sounds = createSounds({ sounds: disk() });
  const list = () => sounds.store.get().sounds;
  expect(await sounds.save(' Buzz ', synth({ cutoff: 500 }))).toBe(true);
  expect(soundOf(list(), synth({ cutoff: 500 }))?.name).toBe('Buzz');
  expect(soundOf(list(), synth({ cutoff: 501 }))).toBeUndefined();
  await sounds.save('buzz', synth({ cutoff: 900 }));
  expect(list()).toHaveLength(1);
  expect(list()[0]!.params.cutoff).toBe(900);
  // the same name for another kind of instrument is another sound
  await sounds.save('Buzz', { ...synth(), type: 'drums', params: defaultParams('drums') });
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
  expect(await sounds.save('Buzz', synth())).toBe(false);
  expect(sounds.store.get().error).toBe('The disk is full');
});
