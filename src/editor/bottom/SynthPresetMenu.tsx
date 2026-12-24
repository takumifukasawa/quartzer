import {
  presetOf,
  presetPitch,
  SYNTH_PRESET_IDS,
  SYNTH_PRESETS,
  type SynthPresetId,
} from '../../commands/synth-presets.ts';
import type { Device } from '../../project/schema.ts';
import { useApp } from '../app.ts';
import { Menu } from '../kit/index.tsx';

const ITEMS = SYNTH_PRESET_IDS.map((id) => {
  const { label, description: title, section } = SYNTH_PRESETS[id];
  return { id, label, title, section };
});

/** Chooses a whole sound for the synth and plays it once. */
export function SynthPresetMenu({ device }: { device: Device }) {
  const { session, player } = useApp();
  const preset = presetOf(device.params);
  return (
    <Menu
      label="Synth preset"
      items={ITEMS}
      value={preset ?? ''}
      onSelect={(chosen) => {
        const id = chosen as SynthPresetId;
        session.run('Synth preset', [
          { op: 'device.applyPreset', deviceId: device.id, preset: id },
        ]);
        // while the music plays, its own notes let the new sound be heard
        if (!player.get().playing) void player.preview(device.trackId, presetPitch(id), 100, 0.6);
      }}
    >
      {preset ? SYNTH_PRESETS[preset].label : 'Custom'}
    </Menu>
  );
}
