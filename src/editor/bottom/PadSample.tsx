import { type DrumPiece, drumParam } from '../../project/devices/drums.ts';
import type { Device } from '../../project/schema.ts';
import { useApp, useProject } from '../app.ts';
import { Button, IconButton, Icons } from '../kit/index.tsx';
import { PEAKS, samplePeaks, wavePath } from '../sample-peaks.ts';
import { loadWav } from '../wav-import.ts';

const H = 56;

/** The recorded sound of a pad, or undefined while it plays the kit's own. */
export function usePadSample(device: Device, piece: DrumPiece) {
  const { samples } = useProject();
  const id = device.pads?.[piece];
  return id === undefined ? undefined : samples.find((s) => s.id === id);
}

/** Puts a WAV file on the pad, or takes it off again. */
export function PadSampleButton({ device, piece }: { device: Device; piece: DrumPiece }) {
  const app = useApp();
  const sample = usePadSample(device, piece);
  return (
    <span className="pad-sample">
      <Button
        className="sample-button"
        aria-label="Load WAV file"
        tip={
          sample
            ? `${sample.name}: choose another WAV file`
            : 'Play a WAV file here instead of the sound of the kit'
        }
        onClick={() => void loadWav(app, device.id, piece)}
      >
        {sample?.name ?? 'Load WAV…'}
      </Button>
      {sample && (
        <IconButton
          label="Back to the kit's sound"
          variant="ghost"
          onClick={() =>
            app.session.run('Back to the kit', [
              { op: 'device.setSample', deviceId: device.id, piece, sampleId: null },
            ])
          }
        >
          {Icons.close}
        </IconButton>
      )}
    </span>
  );
}

/** The recorded sound; what Decay takes away is dark. */
export function PadWave({ device, piece }: { device: Device; piece: DrumPiece }) {
  const sample = usePadSample(device, piece);
  if (!sample) return null;
  const peaks = samplePeaks(sample);
  const share = Math.min(1, Number(device.params[drumParam(piece, 'Decay')]));
  return (
    <svg
      className="graph"
      viewBox={`0 0 ${PEAKS} ${H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path className="sample-rest" d={wavePath(peaks, 0, 1, { x: 0, width: PEAKS, height: H })} />
      <path
        className="sample-wave"
        d={wavePath(peaks, 0, share, { x: 0, width: PEAKS * share, height: H })}
      />
    </svg>
  );
}
