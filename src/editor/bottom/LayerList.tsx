import { type DrumPiece, DRUM_PIECES } from '../../project/devices/drums.ts';
import { MAX_UP_TO, sameSlot } from '../../project/samples.ts';
import type { Device } from '../../project/schema.ts';
import { useApp, useProject } from '../app.ts';
import { Button, EditField, IconButton, Icons } from '../kit/index.tsx';
import { loadLayer } from '../wav-import.ts';

/** Which recorded sound plays at which velocity, softest first; nothing without a recorded sound. */
export function LayerList({ device, piece }: { device: Device; piece?: DrumPiece }) {
  const app = useApp();
  const { samples } = useProject();
  const base = piece ? device.pads?.[piece] : device.sampleId;
  if (base === undefined) return null;
  const layers = (device.layers ?? [])
    .filter((l) => sameSlot(l, piece))
    .sort((a, b) => a.upTo - b.upTo);
  const nameOf = (id: string) => samples.find((s) => s.id === id)?.name ?? '';
  const lowest = layers[0]?.upTo;
  const next = lowest === undefined ? 64 : Math.floor(lowest / 2);
  const slot = { deviceId: device.id, ...(piece ? { piece } : {}) };
  const pitch = piece
    ? (DRUM_PIECES.find((p) => p.id === piece)?.pitches[0] ?? 36)
    : Number(device.params.root);
  const play = (velocity: number) => void app.player.preview(device.trackId, pitch, velocity, 0.6);
  const from = (i: number) => (layers[i - 1]?.upTo ?? 0) + 1;
  return (
    <div className="device-group layers" role="group" aria-label="Velocity layers">
      <div className="device-group-head">
        <h4>Velocity</h4>
        <Button
          disabled={next < 1}
          tip="Play another WAV file for softer notes"
          onClick={() => void loadLayer(app, device.id, piece, next)}
        >
          Add softer…
        </Button>
      </div>
      <ul>
        {layers.map((l, i) => (
          <li key={l.sampleId}>
            <EditField
              label={`Highest velocity of ${nameOf(l.sampleId)}`}
              value={l.upTo}
              spec={{
                min: from(i),
                max: (layers[i + 1]?.upTo ?? MAX_UP_TO + 1) - 1,
                step: 1,
                snap: 10,
                precision: 0,
              }}
              tip="Notes up to this velocity play this sound"
              // a drag gives fractions
              edit={(v) => [
                { op: 'device.setLayer', ...slot, sampleId: l.sampleId, upTo: Math.round(v) },
              ]}
            />
            <Button className="sample-button" tip="Play it" onClick={() => play(l.upTo)}>
              {nameOf(l.sampleId)}
            </Button>
            <IconButton
              label={`Remove ${nameOf(l.sampleId)}`}
              variant="ghost"
              onClick={() =>
                app.session.run('Remove layer', [
                  { op: 'device.setLayer', ...slot, sampleId: l.sampleId, upTo: null },
                ])
              }
            >
              {Icons.close}
            </IconButton>
          </li>
        ))}
        <li>
          <span className="layer-top">127</span>
          <Button className="sample-button" tip="Play it" onClick={() => play(127)}>
            {nameOf(base)}
          </Button>
        </li>
      </ul>
    </div>
  );
}
