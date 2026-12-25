import { useState } from 'react';
import { deviceDef } from '../../project/params.ts';
import { useApp, useProject, useView } from '../app.ts';
import { Button, Dialog, IconButton, Icons, TextField } from '../kit/index.tsx';
import { soundNamed, soundOf } from '../store/sounds.ts';
import { useValue } from '../store/view.ts';

/** Keeps the settings of the selected track's instrument for every project. */
export function SoundsDialog() {
  const { sounds, view } = useApp();
  const project = useProject();
  const trackId = useView((v) => v.trackId);
  const { sounds: all, error } = useValue(sounds.store, (s) => s);
  const device = project.devices.find(
    (d) => d.trackId === trackId && deviceDef(d.type).role === 'instrument',
  );
  const [name, setName] = useState(() => (device && soundOf(all, project, device)?.name) ?? '');
  const close = () => view.set({ dialog: null });
  if (!device) return null;
  const kind = deviceDef(device.type).label;
  const own = all.filter((s) => s.type === device.type);
  const known = soundNamed(own, device.type, name);
  const save = async () => {
    if (name.trim() && (await sounds.save(name, project, device))) close();
  };
  return (
    <Dialog
      title="My sounds"
      width={440}
      onClose={close}
      footer={
        <Button variant="primary" disabled={!name.trim()} onClick={() => void save()}>
          {known ? 'Replace' : 'Save'}
        </Button>
      }
    >
      <p className="note-text">
        {`Keeps this ${kind} with its settings${device.type === 'synth' ? '' : ' and WAV files'} for all projects. Its effects and automation are not part of it.`}
      </p>
      <TextField
        aria-label="Name of the sound"
        placeholder="Name"
        maxLength={80}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) void save();
        }}
      />
      {error && (
        <p className="note-text" data-tone="error" role="alert">
          {error}
        </p>
      )}
      {own.length > 0 && (
        <ul className="own-sounds" aria-label={`Saved for the ${kind}`}>
          {own.map((s) => (
            <li key={s.id}>
              <span>{s.name}</span>
              <IconButton
                label={`Delete ${s.name}`}
                variant="ghost"
                onClick={() => void sounds.remove(s.id)}
              >
                {Icons.close}
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
