import {
  presetOf,
  presetPitch,
  SYNTH_PRESET_IDS,
  SYNTH_PRESETS,
  type SynthPresetId,
} from '../../commands/synth-presets.ts';
import type { Device } from '../../project/schema.ts';
import { useApp } from '../app.ts';
import { Menu, type MenuItem } from '../kit/index.tsx';
import { soundOf, soundParams } from '../store/sounds.ts';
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
  const all = useValue(sounds.store, (s) => s.sounds);
  const own = all.filter((s) => s.type === device.type);
  const synth = device.type === 'synth';
  const mine = soundOf(own, device);
  const preset = synth && !mine ? presetOf(device.params) : null;
  const items: MenuItem[] = [
    ...own.map((s) => ({ id: s.id, label: s.name, section: OWN })),
    { id: MANAGE, label: 'Save or delete…', section: OWN },
    ...(synth ? PRESETS : []),
  ];
  const select = (id: string) => {
    if (id === MANAGE) {
      view.set({ dialog: 'sounds', trackId: device.trackId });
      return;
    }
    const sound = own.find((s) => s.id === id);
    const [label, command] = sound
      ? [
          'My sound',
          { op: 'device.update' as const, deviceId: device.id, params: soundParams(sound) },
        ]
      : [
          'Synth preset',
          {
            op: 'device.applyPreset' as const,
            deviceId: device.id,
            preset: id as SynthPresetId,
          },
        ];
    session.run(label, [command]);
    // while the music plays, its own notes let the new sound be heard
    const pitch = !synth ? 36 : sound ? 60 : presetPitch(id as SynthPresetId);
    if (!player.get().playing) void player.preview(device.trackId, pitch, 100, 0.6);
  };
  return (
    <Menu
      label={synth ? 'Synth preset' : 'Drum sound'}
      items={items}
      value={mine?.id ?? preset ?? ''}
      onSelect={select}
    >
      {mine?.name ?? (preset ? SYNTH_PRESETS[preset].label : synth ? 'Custom' : OWN)}
    </Menu>
  );
}
