import { DRUM_KITS, DRUM_PIECES, type DrumPiece } from '../../project/devices/drums.ts';
import type { Device } from '../../project/schema.ts';
import { useApp } from '../app.ts';
import { Select } from '../kit/index.tsx';
import { pitchName } from './note-edits.ts';

const KIT_LABELS: Record<(typeof DRUM_KITS)[number], string> = {
  '808': '808',
  '909': '909',
  acoustic: 'Acoustic',
  lofi: 'Lo-fi',
  console: 'Console',
};

/** The kit and its sounds: a press plays the sound and shows its knobs. */
export function DrumPads({
  device,
  piece,
  onPiece,
}: {
  device: Device;
  piece: DrumPiece;
  onPiece: (piece: DrumPiece) => void;
}) {
  const { session, player } = useApp();
  return (
    <div className="drum-pads" role="group" aria-label="Drum sounds">
      <div className="drum-kit">
        <h4>Kit</h4>
        <Select
          label="Drum kit"
          items={DRUM_KITS.map((id) => ({ id, label: KIT_LABELS[id] }))}
          value={String(device.params.kit)}
          onChange={(kit) =>
            session.run('Drum kit', [{ op: 'device.update', deviceId: device.id, params: { kit } }])
          }
        />
      </div>
      {DRUM_PIECES.map((p) => (
        <button
          key={p.id}
          type="button"
          className="drum-pad"
          aria-pressed={p.id === piece}
          data-piece={p.id}
          data-recorded={device.pads?.[p.id] !== undefined || undefined}
          onClick={() => {
            onPiece(p.id);
            void player.preview(device.trackId, p.pitches[0], 110);
          }}
        >
          {p.label}
          <small>{pitchName(p.pitches[0])}</small>
        </button>
      ))}
    </div>
  );
}
