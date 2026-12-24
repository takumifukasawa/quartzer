import {
  presetOf,
  presetPitch,
  SYNTH_PRESET_IDS,
  SYNTH_PRESETS,
  type SynthPresetId,
} from '../../commands/synth-presets.ts';
import type { SoundData, StoredSound } from '../../platform/types.ts';
import type { Device } from '../../project/schema.ts';
import { useApp, useProject } from '../app.ts';
import { Menu, type MenuItem } from '../kit/index.tsx';
import { soundCommands, soundOf } from '../store/sounds.ts';
import { useValue } from '../store/view.ts';

const PRESETS: MenuItem[] = SYNTH_PRESET_IDS.map((id) => {
  const { label, description: title, section } = SYNTH_PRESETS[id];
  return { id, label, title, section };
});
const MANAGE = 'manage';
const OWN = 'My sounds';

/** Chooses a whole sound for the instrument, built in or one's own, and plays it once. */
export function SoundMenu({ device }: { device: Device }) {
  const { session, player, sounds, view } = useApp();
  const project = useProject();
  const all = useValue(sounds.store, (s) => s.sounds);
  const own = all.filter((s) => s.type === device.type);
  const synth = device.type === 'synth';
  const drums = device.type === 'drums';
  const mine = soundOf(own, project, device);
  const preset = synth && !mine ? presetOf(device.params) : null;
  const items: MenuItem[] = [
    ...own.map((s) => ({ id: s.id, label: s.name, section: OWN })),
    { id: MANAGE, label: 'Save or delete…', section: OWN },
    ...(synth ? PRESETS : []),
  ];
  const play = (pitch: number) => {
    // while the music plays, its own notes let the new sound be heard
    if (!player.get().playing) void player.preview(device.trackId, pitch, 100, 0.6);
  };
  const selectOwn = async (sound: StoredSound) => {
    let data: SoundData;
    try {
      data = await sounds.data(sound.id);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return session.refuse([{ code: 'invalid-shape', message: `${sound.name}: ${message}` }]);
    }
    // it may have changed, or be gone, since the press
    const now = session.get().project;
    const target = now.devices.find((d) => d.id === device.id);
    if (!target || !session.run('My sound', soundCommands(sound, data, now, target))) return;
    play(synth ? 60 : drums ? 36 : Number(sound.params.root ?? 60));
  };
  const select = (id: string) => {
    if (id === MANAGE) return view.set({ dialog: 'sounds', trackId: device.trackId });
    const sound = own.find((s) => s.id === id);
    if (sound) return void selectOwn(sound);
    const preset = id as SynthPresetId;
    session.run('Synth preset', [{ op: 'device.applyPreset', deviceId: device.id, preset }]);
    play(presetPitch(preset));
  };
  return (
    <Menu
      label={synth ? 'Synth preset' : drums ? 'Drum sound' : 'Sampler sound'}
      items={items}
      value={mine?.id ?? preset ?? ''}
      onSelect={select}
    >
      {mine?.name ?? (preset ? SYNTH_PRESETS[preset].label : synth ? 'Custom' : OWN)}
    </Menu>
  );
}
