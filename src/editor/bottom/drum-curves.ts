import { createDrumVoice } from '../../engine/core/drums.ts';
import { DRUM_PIECES, type DrumPiece } from '../../project/devices/drums.ts';
import type { Device } from '../../project/schema.ts';
import type { Point } from './curve-tools.ts';

const RATE = 24000;
const STEPS = 120;
/** seconds across the graph: long enough for a kick, and a crash shows how it goes on */
const SPAN = 1;

/** The level of the sound over one second, from the voice the engine plays. */
export function drumCurve(device: Device, piece: DrumPiece): Point[] {
  const pitch = DRUM_PIECES.find((p) => p.id === piece)!.pitches[0];
  const event = { key: '', clipId: '', start: 0, duration: 0, pitch, velocity: 127, noiseSeed: 7 };
  const voice = createDrumVoice(RATE, event, device.params);
  const block = new Float32Array((RATE * SPAN) / STEPS);
  return Array.from({ length: STEPS + 1 }, (_, i): Point => {
    block.fill(0);
    if (voice && !voice.done()) voice.render(block, 0, block.length, device.params, () => 0);
    const peak = block.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    // the root shows the quiet end as well; an engine voice peaks at half of full scale
    return [i / STEPS, Math.min(1, Math.sqrt(peak * 2) * 0.92)];
  });
}
