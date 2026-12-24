/**
 * Standard MIDI Files as bytes: notes, names, programs, tempo and time signature. Everything else
 * in a file is skipped.
 */
declare class TextDecoder {
  constructor(label?: string, options?: { fatal?: boolean });
  decode(bytes: Uint8Array): string;
}
declare class TextEncoder {
  encode(text: string): Uint8Array;
}

export type SmfNote = {
  channel: number;
  pitch: number;
  velocity: number;
  /** ticks */
  start: number;
  end: number;
};
export type SmfTrack = {
  name: string;
  notes: SmfNote[];
  /** the first program of each channel */
  programs: ReadonlyMap<number, number>;
};
export type Smf = {
  /** ticks per quarter note */
  ppq: number;
  tempos: { tick: number; bpm: number }[];
  signatures: { tick: number; beats: number; unit: number }[];
  tracks: SmfTrack[];
};

/** the file is damaged or of a kind that cannot be read; the message is for people */
export class SmfError extends Error {}

function decodeText(bytes: Uint8Array): string {
  // the format names no encoding; Japanese tools have long written Shift_JIS
  for (const label of ['utf-8', 'shift_jis'])
    try {
      return new TextDecoder(label, { fatal: true }).decode(bytes);
    } catch {
      // not this one
    }
  return new TextDecoder('windows-1252').decode(bytes);
}

function createReader(bytes: Uint8Array) {
  let at = 0;
  const need = (n: number) => {
    if (at + n > bytes.length) throw new SmfError('The file ends too early; it may be damaged');
  };
  const u8 = () => {
    need(1);
    return bytes[at++] as number;
  };
  const take = (n: number) => {
    need(n);
    at += n;
    return bytes.subarray(at - n, at);
  };
  return {
    u8,
    take,
    u16: () => u8() * 256 + u8(),
    u32: () => ((u8() * 256 + u8()) * 256 + u8()) * 256 + u8(),
    tag: () => String.fromCharCode(...take(4)),
    /** seven bits a byte, the high bit says that more follow */
    varint: () => {
      let v = 0;
      for (let i = 0; i < 4; i++) {
        const b = u8();
        v = v * 128 + (b & 0x7f);
        if (b < 0x80) return v;
      }
      throw new SmfError('A length in the file is not valid; it may be damaged');
    },
    left: () => bytes.length - at,
  };
}

function readTrack(bytes: Uint8Array, smf: Smf): SmfTrack {
  const r = createReader(bytes);
  const notes: SmfNote[] = [];
  const programs = new Map<number, number>();
  /** notes whose end has not come yet, oldest first */
  const open = new Map<number, SmfNote[]>();
  let name = '';
  let tick = 0;
  let status = 0;
  while (r.left() > 0) {
    tick += r.varint();
    let first = r.u8();
    if (first === 0xff) {
      const type = r.u8();
      const data = r.take(r.varint());
      const [a = 0, b = 0, c = 0] = data;
      if (type === 0x2f) break;
      if (type === 0x03 && !name) name = decodeText(data).replaceAll('\0', '').trim();
      if (type === 0x51 && data.length === 3 && a + b + c > 0)
        smf.tempos.push({ tick, bpm: 60_000_000 / (a * 65536 + b * 256 + c) });
      if (type === 0x58) smf.signatures.push({ tick, beats: a, unit: 2 ** b });
      continue;
    }
    if (first === 0xf0 || first === 0xf7) {
      r.take(r.varint());
      continue;
    }
    if (first >= 0x80) {
      status = first;
      first = r.u8();
    }
    // without a status byte the last one still holds
    if (status < 0x80 || status >= 0xf0)
      throw new SmfError('An event in the file is not valid; it may be damaged');
    const kind = status & 0xf0;
    const channel = status & 0x0f;
    const second = kind === 0xc0 || kind === 0xd0 ? 0 : r.u8();
    if (kind === 0xc0 && !programs.has(channel)) programs.set(channel, first & 0x7f);
    if (kind !== 0x80 && kind !== 0x90) continue;
    const key = channel * 128 + (first & 0x7f);
    if (kind === 0x90 && second > 0) {
      const note = { channel, pitch: first & 0x7f, velocity: second & 0x7f, start: tick, end: -1 };
      notes.push(note);
      open.set(key, [...(open.get(key) ?? []), note]);
    } else {
      const note = open.get(key)?.shift();
      if (note) note.end = tick;
    }
  }
  for (const n of notes) if (n.end < 0) n.end = tick;
  return { name, notes, programs };
}

export function readSmf(bytes: Uint8Array): Smf {
  const r = createReader(bytes);
  if (r.left() < 14 || r.tag() !== 'MThd') throw new SmfError('This is not a MIDI file');
  const header = createReader(r.take(r.u32()));
  const format = header.u16();
  header.u16();
  const division = header.u16();
  if (format > 1) throw new SmfError('MIDI files of format 2 (separate patterns) cannot be read');
  if (division >= 0x8000 || division === 0)
    throw new SmfError('This file counts in film frames, not in beats; it cannot be read');
  const smf: Smf = { ppq: division, tempos: [], signatures: [], tracks: [] };
  while (r.left() >= 8) {
    const tag = r.tag();
    const body = r.take(r.u32());
    if (tag === 'MTrk') smf.tracks.push(readTrack(body, smf));
  }
  return smf;
}

const varint = (v: number): number[] => {
  const out = [v & 0x7f];
  for (let rest = v >>> 7; rest > 0; rest >>>= 7) out.unshift((rest & 0x7f) | 0x80);
  return out;
};
const u32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const chunk = (tag: string, body: readonly number[]) => [
  ...Array.from(tag, (c) => c.charCodeAt(0)),
  ...u32(body.length),
];

type Timed = { tick: number; order: number; data: number[] };
function track(events: Timed[]): number[] {
  const out: number[] = [];
  let at = 0;
  for (const e of events.sort((a, b) => a.tick - b.tick || a.order - b.order)) {
    for (const b of varint(e.tick - at)) out.push(b);
    for (const b of e.data) out.push(b);
    at = e.tick;
  }
  out.push(0, 0xff, 0x2f, 0);
  return out;
}

/** Format 1: tempo and time signature (4/4) in a track of their own, then the tracks. */
export function writeSmf(p: {
  ppq: number;
  bpm: number;
  name: string;
  tracks: readonly { name: string; notes: readonly SmfNote[] }[];
}): Uint8Array<ArrayBuffer> {
  const title = (text: string): Timed => {
    const bytes = [...new TextEncoder().encode(text)];
    return { tick: 0, order: 0, data: [0xff, 0x03, ...varint(bytes.length), ...bytes] };
  };
  const beat = Math.round(60_000_000 / p.bpm);
  const bodies = [
    track([
      title(p.name),
      { tick: 0, order: 1, data: [0xff, 0x51, 3, ...u32(beat).slice(1)] },
      { tick: 0, order: 1, data: [0xff, 0x58, 4, 4, 2, 24, 8] },
    ]),
    ...p.tracks.map((t) =>
      track([
        title(t.name),
        ...t.notes.flatMap((n): Timed[] => [
          { tick: n.start, order: 2, data: [0x90 | n.channel, n.pitch, n.velocity] },
          // a note that ends where the next one begins ends first
          { tick: n.end, order: 1, data: [0x80 | n.channel, n.pitch, 0] },
        ]),
      ]),
    ),
  ];
  const head = [0, 1, 0, bodies.length, (p.ppq >> 8) & 255, p.ppq & 255];
  const parts = [
    [...chunk('MThd', head), ...head],
    ...bodies.flatMap((b) => [chunk('MTrk', b), b]),
  ];
  const out = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of parts) {
    out.set(x, at);
    at += x.length;
  }
  return out;
}
