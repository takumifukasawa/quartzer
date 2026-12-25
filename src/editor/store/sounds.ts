import type { Command } from '../../commands/batch.ts';
import type { Platform, SoundData, SoundFile, StoredSound } from '../../platform/types.ts';
import { hashKeys } from '../../procedural/random.ts';
import { defaultParams, paramDef, paramProblem, type ParamValue } from '../../project/params.ts';
import { slotName, slotsOf, upToOf } from '../../project/samples.ts';
import { type Device, type Project, type Sample, zDrumPiece } from '../../project/schema.ts';
import { createStore, type Store } from './view.ts';

export type SoundsState = { sounds: readonly StoredSound[]; error: string | null };
export type Sounds = {
  store: Pick<Store<SoundsState>, 'get' | 'subscribe'>;
  /** keeps an instrument with its recorded sounds; one of the same kind and name is replaced */
  save: (name: string, project: Project, device: Device) => Promise<boolean>;
  data: (id: string) => Promise<SoundData>;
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

const hashes = new WeakMap<Sample, string>();
const hashOf = (s: Sample): string => {
  let hash = hashes.get(s);
  if (!hash) {
    hash = `${s.data.length}-${hashKeys(s.data)}-${hashKeys('again', s.data)}`;
    hashes.set(s, hash);
  }
  return hash;
};

/** The recorded sounds of an instrument by slot. */
function recorded(project: Project, device: Device): Record<string, Sample> {
  return Object.fromEntries(
    slotsOf(device).flatMap(([slot, id]) => {
      const sample = project.samples.find((s) => s.id === id);
      return sample ? [[slot, sample]] : [];
    }),
  );
}

/** The saved sound that the instrument has, or undefined when something was changed since. */
export function soundOf(
  sounds: readonly StoredSound[],
  project: Project,
  device: Device,
): StoredSound | undefined {
  const now = recorded(project, device);
  const sameFiles = (files: Record<string, SoundFile>) =>
    Object.keys(files).length === Object.keys(now).length &&
    Object.entries(files).every(([slot, f]) => {
      const sample = now[slot];
      return sample !== undefined && hashOf(sample) === f.hash;
    });
  return sounds.find(
    (s) =>
      s.type === device.type &&
      Object.entries(soundParams(s)).every(([id, v]) => device.params[id] === v) &&
      (!s.files || sameFiles(s.files)),
  );
}

/** The edits that give an instrument a saved sound. A file it has in the same place stays. */
export function soundCommands(
  sound: StoredSound,
  data: SoundData,
  project: Project,
  device: Device,
): Command[] {
  const commands: Command[] = [
    { op: 'device.update', deviceId: device.id, params: soundParams(sound) },
  ];
  const { files } = sound;
  if (!files) return commands;
  const now = recorded(project, device);
  const to = (slot: string) => {
    const piece = zDrumPiece.safeParse(slotName(slot));
    return { deviceId: device.id, ...(piece.success ? { piece: piece.data } : {}) };
  };
  const stays = (slot: string) => {
    const has = now[slot];
    return has !== undefined && hashOf(has) === files[slot]?.hash;
  };
  // layers go first: a new one may end at the same velocity, and none can be left alone
  for (const [slot, { id }] of Object.entries(now))
    if (upToOf(slot) !== null && !stays(slot))
      commands.push({ op: 'device.setLayer', ...to(slot), sampleId: id, upTo: null });
  for (const slot of Object.keys(now))
    if (upToOf(slot) === null && !files[slot])
      commands.push({ op: 'device.setSample', ...to(slot), sampleId: null });
  for (const [slot, { hash: _, ...file }] of Object.entries(files)) {
    if (stays(slot)) continue;
    const sampleId = `smp_${crypto.randomUUID()}`;
    const upTo = upToOf(slot);
    commands.push(
      { op: 'sample.add', ...file, id: sampleId, data: data[slot] ?? '' },
      upTo === null
        ? { op: 'device.setSample', ...to(slot), sampleId }
        : { op: 'device.setLayer', ...to(slot), sampleId, upTo },
    );
  }
  return commands;
}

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
    data: (id) => platform.sounds.data(id),
    save: (given, project, device) => {
      const { type, params } = device;
      const name = given.trim();
      const files: Record<string, SoundFile> = {};
      const data: SoundData = {};
      for (const [slot, sample] of Object.entries(recorded(project, device))) {
        const { id: _, data: text, ...about } = sample;
        files[slot] = { ...about, hash: hashOf(sample) };
        data[slot] = text;
      }
      const id = soundNamed(store.get().sounds, type, name)?.id ?? `snd_${crypto.randomUUID()}`;
      return attempt(() =>
        platform.sounds.put(
          { id, name, type, params: { ...params }, savedAt: Date.now(), files },
          data,
        ),
      );
    },
    remove: async (id) => {
      await attempt(() => platform.sounds.remove(id));
    },
  };
}
