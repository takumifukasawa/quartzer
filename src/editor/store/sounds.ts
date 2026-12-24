import type { Platform, StoredSound } from '../../platform/types.ts';
import { defaultParams, paramDef, paramProblem, type ParamValue } from '../../project/params.ts';
import type { Device } from '../../project/schema.ts';
import { createStore, type Store } from './view.ts';

export type SoundsState = { sounds: readonly StoredSound[]; error: string | null };
export type Sounds = {
  store: Pick<Store<SoundsState>, 'get' | 'subscribe'>;
  /** keeps the settings of an instrument; one of the same kind and name is replaced */
  save: (name: string, device: Device) => Promise<boolean>;
  remove: (id: string) => Promise<void>;
};

/** Settings that this Quartzer knows; what the sound does not say, or says wrongly, is the default. */
export function soundParams(sound: Pick<StoredSound, 'type' | 'params'>) {
  const params: Record<string, ParamValue> = defaultParams(sound.type);
  for (const [id, value] of Object.entries(sound.params)) {
    const def = paramDef(sound.type, id);
    if (def && !paramProblem(def, value)) params[id] = value;
  }
  return params;
}

export const soundNamed = (
  sounds: readonly StoredSound[],
  type: Device['type'],
  name: string,
): StoredSound | undefined =>
  sounds.find((s) => s.type === type && s.name.toLowerCase() === name.trim().toLowerCase());

/** The saved sound these settings are, or undefined when something was changed since. */
export const soundOf = (sounds: readonly StoredSound[], device: Device): StoredSound | undefined =>
  sounds.find(
    (s) =>
      s.type === device.type &&
      Object.entries(soundParams(s)).every(([id, v]) => device.params[id] === v),
  );

/** The person's own instrument settings, for every project. */
export function createSounds(platform: Pick<Platform, 'sounds'>): Sounds {
  const store = createStore<SoundsState>({ sounds: [], error: null });
  const run = async (change?: () => Promise<void>) => {
    try {
      await change?.();
      const sounds = await platform.sounds.list();
      store.set({ sounds: sounds.sort((a, b) => a.name.localeCompare(b.name)), error: null });
      return true;
    } catch (e) {
      store.set({ error: e instanceof Error ? e.message : String(e) });
      return false;
    }
  };
  // one at a time: a slow first look must not undo what a later save has shown
  let last: Promise<unknown> = Promise.resolve();
  const attempt = (change?: () => Promise<void>): Promise<boolean> => {
    const next = last.then(() => run(change));
    last = next;
    return next;
  };
  void attempt();
  return {
    store,
    save: (given, { type, params }) => {
      const name = given.trim();
      const id = soundNamed(store.get().sounds, type, name)?.id ?? `snd_${crypto.randomUUID()}`;
      return attempt(() =>
        platform.sounds.put({ id, name, type, params: { ...params }, savedAt: Date.now() }),
      );
    },
    remove: async (id) => {
      await attempt(() => platform.sounds.remove(id));
    },
  };
}
