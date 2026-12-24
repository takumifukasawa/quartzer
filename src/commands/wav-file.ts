import { encodeSamples, MAX_SAMPLE_SECONDS } from '../project/samples.ts';
import type { DrumPiece } from '../project/devices/drums.ts';
import type { Project, Sample } from '../project/schema.ts';
import type { Command } from './batch.ts';

/** Why a file cannot be read, in words for the person who chose it. */
export class WavError extends Error {}

export type WavFile = Omit<Sample, 'id' | 'name'> & { warnings: string[] };

/** Reads PCM (8 to 32 bits) and float WAV files. The project keeps 16 bits and two channels. */
export function readWav(bytes: Uint8Array): WavFile {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) =>
    at + 4 <= bytes.length ? String.fromCharCode(...bytes.subarray(at, at + 4)) : '';
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new WavError('This is not a WAV file');
  let format: { code: number; channels: number; rate: number; bits: number; align: number } | null =
    null;
  let body: { at: number; size: number } | null = null;
  for (let at = 12; at + 8 <= bytes.length && !body;) {
    const size = view.getUint32(at + 4, true);
    const start = at + 8;
    if (tag(at) === 'fmt ') {
      if (size < 16 || start + size > bytes.length) throw new WavError('The WAV file is damaged');
      const code = view.getUint16(start, true);
      format = {
        // "extensible" says the real format further on
        code: code === 0xfffe && size >= 26 ? view.getUint16(start + 24, true) : code,
        channels: view.getUint16(start + 2, true),
        rate: view.getUint32(start + 4, true),
        align: view.getUint16(start + 12, true),
        bits: view.getUint16(start + 14, true),
      };
    } else if (tag(at) === 'data')
      // a recorder that was cut off leaves a wrong size: read what is there
      body = { at: start, size: Math.min(size, bytes.length - start) };
    at = start + size + (size % 2);
  }
  if (!format || !body) throw new WavError('The WAV file is damaged');
  const { code, bits, rate, align, channels: all } = format;
  const float = code === 3;
  const reader = readerOf(view, float, bits);
  if ((code !== 1 && !float) || !reader)
    throw new WavError('This kind of WAV file cannot be read (only PCM and float can)');
  if (!all || align !== (all * bits) / 8) throw new WavError('The WAV file is damaged');
  if (rate < 8000 || rate > 192000) throw new WavError(`${rate} Hz cannot be used`);
  const frames = Math.floor(body.size / align);
  if (!frames) throw new WavError('There is no sound in this file');
  if (frames > rate * MAX_SAMPLE_SECONDS)
    throw new WavError(
      `The file is ${Math.ceil(frames / rate)} seconds long; at most ${MAX_SAMPLE_SECONDS} can be used`,
    );

  const channels = all === 1 ? 1 : 2;
  const values = new Float32Array(frames * channels);
  let peak = 0;
  for (let f = 0; f < frames; f++)
    for (let c = 0; c < channels; c++) {
      const x = reader(body.at + f * align + (c * bits) / 8);
      const v = Number.isFinite(x) ? x : 0;
      values[f * channels + c] = v;
      peak = Math.max(peak, Math.abs(v));
    }
  const warnings: string[] = [];
  if (all > 2) warnings.push(`Only the first two of ${all} channels are used`);
  const over = float && peak > 1;
  if (over) warnings.push('It was louder than full scale and is turned down to fit');
  const scale = 32768 / (over ? peak : 1);
  const pcm = new Int16Array(values.length);
  for (let i = 0; i < pcm.length; i++)
    pcm[i] = Math.max(-32768, Math.min(32767, Math.round((values[i] as number) * scale)));
  return { rate, channels, frames, data: encodeSamples(pcm), warnings };
}

function readerOf(v: DataView, float: boolean, bits: number): ((at: number) => number) | null {
  if (float && bits === 32) return (at) => v.getFloat32(at, true);
  if (float && bits === 64) return (at) => v.getFloat64(at, true);
  if (float) return null;
  if (bits === 8) return (at) => (v.getUint8(at) - 128) / 128;
  if (bits === 16) return (at) => v.getInt16(at, true) / 32768;
  if (bits === 24) return (at) => ((v.getInt8(at + 2) << 16) | v.getUint16(at, true)) / 8388608;
  if (bits === 32) return (at) => v.getInt32(at, true) / 2147483648;
  return null;
}

/** a file's name as the name of a sound or a track */
export const soundName = (file: string): string =>
  file
    .replace(/\.[^.]*$/, '')
    .trim()
    .slice(0, 80)
    .trim() || 'Sound';

/** a clip lasts at least this long, so that it can be seen and taken hold of */
const SHORTEST_CLIP = 0.05;

type NewId = () => string;
const addSample = (wav: WavFile, name: string, id: string): Command => {
  const { rate, channels, frames, data } = wav;
  return { op: 'sample.add', id, name, rate, channels, frames, data };
};

/** Gives a sampler another sound, played whole. */
export function loadCommands(wav: WavFile, name: string, deviceId: string, id: string): Command[] {
  return [
    addSample(wav, name, id),
    { op: 'device.setSample', deviceId, sampleId: id },
    { op: 'device.update', deviceId, params: { start: 0, end: 1, loopStart: 0 } },
  ];
}

/** A new track that plays the file once, as it is, at `start` (ticks). */
export function importWavCommands(
  wav: WavFile,
  name: string,
  start: number,
  newId: NewId,
): Command[] {
  const [trackId, deviceId, clipId] = [`trk_${newId()}`, `dev_${newId()}`, `clp_${newId()}`];
  const duration = Math.max(SHORTEST_CLIP, Number((wav.frames / wav.rate).toFixed(4)));
  return [
    { op: 'track.add', id: trackId, name, instrument: 'sampler', instrumentId: deviceId },
    ...loadCommands(wav, name, deviceId, `smp_${newId()}`),
    { op: 'clip.add', id: clipId, trackId, name, start, timeBase: 'seconds', duration },
    { op: 'note.add', clipId, pitch: 60, start: 0, duration, velocity: 127 },
  ];
}

/** Puts a sound on a pad of a drum kit. */
export const padCommands = (
  wav: WavFile,
  name: string,
  deviceId: string,
  piece: DrumPiece,
  id: string,
): Command[] => [
  addSample(wav, name, id),
  { op: 'device.setSample', deviceId, piece, sampleId: id },
];

/** Another sound for notes up to a velocity, on a sampler or on a pad. */
export const layerFileCommands = (
  wav: WavFile,
  name: string,
  deviceId: string,
  piece: DrumPiece | undefined,
  upTo: number,
  id: string,
): Command[] => [
  addSample(wav, name, id),
  { op: 'device.setLayer', deviceId, ...(piece ? { piece } : {}), sampleId: id, upTo },
];

export const drumsOf = (p: Project, trackId: string) =>
  p.devices.find((d) => d.trackId === trackId && d.type === 'drums');
export const samplerOf = (p: Project, trackId: string) =>
  p.devices.find((d) => d.trackId === trackId && d.type === 'sampler');
