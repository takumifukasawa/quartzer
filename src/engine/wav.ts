export type BitDepth = 16 | 24;

/** Stereo PCM WAV. Samples outside -1..1 are cut off, broken ones become silence. */
export function encodeWav(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  bits: BitDepth = 16,
): Uint8Array<ArrayBuffer> {
  const bytes = bits / 8;
  const dataSize = left.length * 2 * bytes;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2 * bytes, true);
  view.setUint16(32, 2 * bytes, true);
  view.setUint16(34, bits, true);
  text(36, 'data');
  view.setUint32(40, dataSize, true);
  const max = 2 ** (bits - 1) - 1;
  let at = 44;
  for (let i = 0; i < left.length; i++)
    for (const channel of [left, right]) {
      const x = channel[i] as number;
      const v = Math.round((Number.isFinite(x) ? Math.min(1, Math.max(-1, x)) : 0) * max);
      view.setInt16(at, bits === 16 ? v : v & 0xffff, true);
      if (bits === 24) view.setInt8(at + 2, v >> 16);
      at += bytes;
    }
  return new Uint8Array(buffer);
}
