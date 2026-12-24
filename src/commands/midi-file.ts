import { resolveClipNotes } from '../procedural/resolve.ts';
import { drumAt } from '../project/devices/drums.ts';
import { TEMPO_BPM } from '../project/params.ts';
import type { Project } from '../project/schema.ts';
import { PPQ, secondsToTicks, TICKS_PER_BAR } from '../project/time.ts';
import type { Command } from './batch.ts';
import { readSmf, type SmfNote, writeSmf } from './smf.ts';
import type { SynthPresetId } from './synth-presets.ts';

/** General MIDI: channel 10 is drums */
const DRUM_CHANNEL = 9;
/** General MIDI families of eight programs, as the nearest preset */
const FAMILIES: readonly SynthPresetId[] = [
  'electricPiano',
  'bell',
  'organ',
  'pluck',
  'pluckBass',
  'warmPad',
  'warmPad',
  'sawLead',
  'softLead',
  'softLead',
  'squareLead',
  'warmPad',
  'glassPad',
  'pluck',
  'marimba',
  'wind',
];

/** The notes as they sound, with their rules applied. Tracks that are muted are written too. */
export function projectToMidi(project: Project): Uint8Array<ArrayBuffer> {
  let melodic = 0;
  const tracks = project.tracks.map((t) => {
    const drums = project.devices.some((d) => d.trackId === t.id && d.type === 'drums');
    // sixteen channels without the one for drums, then from the start again
    const next = melodic % 15;
    const channel = drums ? DRUM_CHANNEL : next < DRUM_CHANNEL ? next : next + 1;
    if (!drums) melodic += 1;
    const notes: SmfNote[] = [];
    for (const clip of project.clips) {
      if (clip.trackId !== t.id) continue;
      const ticks = (v: number) =>
        clip.start +
        Math.round(clip.timeBase === 'ticks' ? v : secondsToTicks(v, project.tempo.bpm));
      for (const n of resolveClipNotes(project, clip)) {
        if (n.start >= clip.duration) continue;
        const start = ticks(n.start);
        const end = Math.max(start + 1, ticks(Math.min(clip.duration, n.start + n.duration)));
        notes.push({ channel, pitch: n.pitch, velocity: n.velocity, start, end });
      }
    }
    return { name: t.name, notes: withoutOverlaps(notes) };
  });
  return writeSmf({ ppq: PPQ, bpm: project.tempo.bpm, name: project.name, tracks });
}

/** A key cannot go down twice: a note ends where the next one of its pitch begins. */
function withoutOverlaps(notes: readonly SmfNote[]): SmfNote[] {
  const last = new Map<number, SmfNote>();
  const out: SmfNote[] = [];
  for (const n of [...notes].sort((a, b) => a.start - b.start || a.end - b.end)) {
    const before = last.get(n.pitch);
    if (before && before.end > n.start) before.end = n.start;
    const note = { ...n };
    last.set(n.pitch, note);
    out.push(note);
  }
  return out.filter((n) => n.end > n.start);
}

export type MidiPart = { name: string; notes: number; drums: boolean; commands: Command[] };
export type MidiImport = {
  /** the tempo at the start, or null when the file has none */
  bpm: number | null;
  /** one track each */
  parts: MidiPart[];
  /** what of the file is lost, for people */
  warnings: string[];
};

/**
 * Reads a file into tracks to add; `unique` gives a new id part each time. Throws `SmfError` for a
 * file that cannot be read.
 */
export function readMidi(bytes: Uint8Array, unique: () => string): MidiImport {
  const smf = readSmf(bytes);
  const scale = PPQ / smf.ppq;
  const warnings: string[] = [];
  const parts = smf.tracks.flatMap((t, i) => {
    const channels = [...new Set(t.notes.map((n) => n.channel))].sort((a, b) => a - b);
    return channels.map((channel): MidiPart => {
      const drums = channel === DRUM_CHANNEL;
      const base = t.name || (drums ? 'Drums' : `Track ${i + 1}`);
      const several = channels.length > 1 && !(drums && !t.name);
      const name = `${base.slice(0, 70)}${several ? ` ch ${channel + 1}` : ''}`;
      const program = t.programs.get(channel);
      const trackId = `trk_${unique()}`;
      const deviceId = `dev_${unique()}`;
      const notes = t.notes
        .filter((n) => n.channel === channel)
        .map((n) => {
          const start = Math.round(n.start * scale);
          return {
            pitch: n.pitch,
            velocity: n.velocity,
            start,
            duration: Math.max(1, Math.round(n.end * scale) - start),
          };
        });
      const bar = (tick: number, round: (v: number) => number) =>
        round(tick / TICKS_PER_BAR) * TICKS_PER_BAR;
      const start = bar(
        notes.reduce((m, n) => Math.min(m, n.start), Infinity),
        Math.floor,
      );
      const end = bar(
        notes.reduce((m, n) => Math.max(m, n.start + n.duration), 0),
        Math.ceil,
      );
      if (drums) {
        const silent = notes.filter((n) => !drumAt(n.pitch)).length;
        if (silent)
          warnings.push(`${name}: ${silent} notes are for drums that the kit does not have`);
      }
      return {
        name,
        notes: notes.length,
        drums,
        commands: [
          {
            op: 'track.add',
            id: trackId,
            name,
            instrument: drums ? 'drums' : 'synth',
            instrumentId: deviceId,
            // many parts at once would be too loud together
            gain: -6,
          },
          ...(!drums && program !== undefined
            ? [
                {
                  op: 'device.applyPreset' as const,
                  deviceId,
                  preset: FAMILIES[program >> 3] as SynthPresetId,
                },
              ]
            : []),
          {
            op: 'clip.add',
            trackId,
            name,
            start,
            timeBase: 'ticks',
            duration: end - start,
            notes: notes.map((n) => ({ ...n, start: n.start - start })),
          },
        ],
      };
    });
  });
  const tempos = smf.tempos.sort((a, b) => a.tick - b.tick);
  const first = tempos[0];
  if (new Set(tempos.map((t) => t.bpm.toFixed(2))).size > 1)
    warnings.push('The tempo changes in this file; only the first one can be used');
  if (smf.signatures.some((s) => s.beats !== 4 || s.unit !== 4))
    warnings.push('Parts of it are not in 4/4; the bar lines will not match, the notes will');
  const bpm = first
    ? Number(Math.min(TEMPO_BPM.max, Math.max(TEMPO_BPM.min, first.bpm)).toFixed(2))
    : null;
  if (first && bpm !== null && Math.abs(bpm - first.bpm) > 0.01)
    warnings.push(`Its tempo of ${first.bpm.toFixed(1)} BPM is outside of what Quartzer plays`);
  return { bpm, parts, warnings };
}

export const importCommands = (midi: MidiImport, useTempo: boolean): Command[] => [
  ...(useTempo && midi.bpm !== null ? [{ op: 'tempo.set' as const, bpm: midi.bpm }] : []),
  ...midi.parts.flatMap((p) => p.commands),
];
