import { base64Length, fromBase64, isBase64, toBase64 } from './base64.ts';
import type { Problem } from './problems.ts';
import type { Device, Layer, Project, Sample } from './schema.ts';

/** Sounds live inside the project, so one file is the whole song; these limits keep it usable. */
export const MAX_SAMPLE_SECONDS = 60;
/** all sounds of a project together, in characters of base64: about 48 MB of samples */
export const MAX_SAMPLE_TEXT = 64_000_000;

type Shape = Pick<Sample, 'frames' | 'channels'>;
const bytesOf = ({ frames, channels }: Shape) => frames * channels * 2;

/** 16-bit little-endian PCM, channels interleaved */
export function encodeSamples(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < pcm.length; i++) view.setInt16(i * 2, pcm[i] as number, true);
  return toBase64(bytes);
}

const decoded = new WeakMap<Sample, Int16Array>();
/** The same array for the same sample: it is asked for with every edit. */
export function decodeSamples(sample: Sample): Int16Array {
  let pcm = decoded.get(sample);
  if (!pcm) {
    const view = new DataView(fromBase64(sample.data, bytesOf(sample)).buffer);
    pcm = new Int16Array(view.byteLength / 2);
    for (let i = 0; i < pcm.length; i++) pcm[i] = view.getInt16(i * 2, true);
    decoded.set(sample, pcm);
  }
  return pcm;
}

/** Why the sound cannot be used, or null. Quick: it runs with every edit. */
export function sampleProblem(s: Sample): string | null {
  if (s.frames > s.rate * MAX_SAMPLE_SECONDS) return `is longer than ${MAX_SAMPLE_SECONDS} seconds`;
  if (s.data.length !== base64Length(bytesOf(s)))
    return 'data does not have the length that frames and channels say';
  return null;
}

/** Looks at every character; only for data that comes from outside. */
export const sampleDataProblem = (s: Pick<Sample, 'data'>): string | null =>
  isBase64(s.data) ? null : 'data is not base64';

/** the loudest velocity, 127, always belongs to the sound the layers are added to */
export const MAX_UP_TO = 126;
export const sameSlot = (l: Pick<Layer, 'piece'>, piece: Layer['piece']): boolean =>
  l.piece === piece;

/** A slot is `main` (a sampler) or a drum; a layer of it is `kick@60`. */
export const slotName = (key: string): string => key.split('@')[0] as string;
export const upToOf = (key: string): number | null => {
  const at = key.indexOf('@');
  return at < 0 ? null : Number(key.slice(at + 1));
};

type WithSounds = Pick<Device, 'sampleId' | 'pads' | 'layers'>;
/** Slots and the ids of their sounds, the layers after what they are added to. */
export const slotsOf = (d: WithSounds): [slot: string, sampleId: string][] => [
  ...(d.sampleId === undefined ? [] : [['main', d.sampleId] as [string, string]]),
  ...Object.entries(d.pads ?? {}),
  ...(d.layers ?? []).map((l): [string, string] => [`${l.piece ?? 'main'}@${l.upTo}`, l.sampleId]),
];
/** Ids of the sounds a device plays. */
export const samplesOf = (d: WithSounds): string[] => slotsOf(d).map(([, id]) => id);

/** What is wrong with the layers of a device, or null. */
function layersProblem(d: Device): string | null {
  const seen = new Set<string>();
  for (const { piece, upTo, sampleId } of d.layers ?? []) {
    if ((piece ? d.pads?.[piece] : d.sampleId) === undefined)
      return `a layer of "${piece ?? 'main'}" needs a recorded sound there`;
    for (const key of [`${piece}@${upTo}`, `${piece}/${sampleId}`]) {
      if (seen.has(key)) return 'two layers have the same velocity or the same sound';
      seen.add(key);
    }
  }
  return null;
}

export function samplesProblems(p: Pick<Project, 'samples' | 'devices'>): Problem[] {
  const out: Problem[] = [];
  let total = 0;
  p.samples.forEach((s, i) => {
    total += s.data.length;
    const problem = sampleProblem(s);
    if (problem)
      out.push({
        code: 'out-of-range',
        path: `samples.${i}`,
        targetId: s.id,
        message: `"${s.name}" ${problem}`,
      });
  });
  if (total > MAX_SAMPLE_TEXT)
    out.push({
      code: 'out-of-range',
      path: 'samples',
      message: 'the sounds of the project are too large together (at most about 48 MB)',
    });
  p.devices.forEach((d, i) => {
    const path = `devices.${i}`;
    if (d.sampleId !== undefined && d.type !== 'sampler')
      out.push({ code: 'conflict', path, targetId: d.id, message: 'only a sampler has a sample' });
    if (d.pads && d.type !== 'drums')
      out.push({ code: 'conflict', path, targetId: d.id, message: 'only drums have pads' });
    const layers = layersProblem(d);
    if (layers) out.push({ code: 'conflict', path, targetId: d.id, message: layers });
    for (const id of samplesOf(d))
      if (!p.samples.some((s) => s.id === id))
        out.push({
          code: 'unknown-id',
          path,
          targetId: d.id,
          message: `sample "${id}" does not exist`,
        });
  });
  return out;
}

/** The project for reading by people and agents: sounds without their megabytes of data. */
export const withoutSampleData = (p: Project): Project =>
  p.samples.length
    ? {
        ...p,
        samples: p.samples.map((s) => ({ ...s, data: `(${s.data.length} characters of base64)` })),
      }
    : p;
