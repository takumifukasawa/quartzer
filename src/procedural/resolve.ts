import type {
  BeatGenerator,
  Clip,
  HumanizeGenerator,
  Note,
  PatternGenerator,
  Project,
} from '../project/schema.ts';
import { ticksToSeconds } from '../project/time.ts';
import { beatNotes } from './beat.ts';
import { humanizeNotes } from './humanize.ts';
import { patternNotes } from './pattern.ts';

/** A note as it will sound: times in seconds from the project start, rules already applied. */
export type ResolvedEvent = {
  trackId: string;
  clipId: string;
  noteId: string;
  start: number;
  duration: number;
  pitch: number;
  velocity: number;
};

export type ClipGenerators = {
  pattern?: PatternGenerator;
  beat?: BeatGenerator;
  humanize?: HumanizeGenerator;
};

export function clipGenerators(project: Project, clipId: string): ClipGenerators {
  const out: ClipGenerators = {};
  for (const g of project.generators) {
    if (g.type === 'pattern' && g.clipId === clipId) out.pattern = g;
    if (g.type === 'beat' && g.clipId === clipId) out.beat = g;
    if (g.type === 'humanize' && g.clipId === clipId) out.humanize = g;
  }
  return out;
}

/** The clip's notes with its rules applied, in the clip's time base: stored, then generated. */
export function resolveClipNotes(project: Project, clip: Clip): Note[] {
  const { pattern, beat, humanize } = clipGenerators(project, clip.id);
  const notes = [
    ...clip.notes,
    ...(pattern ? patternNotes(pattern, clip, project.seed) : []),
    ...(beat ? beatNotes(beat, clip, project.seed) : []),
  ];
  return humanize ? humanizeNotes(humanize, clip, notes, project.seed) : notes;
}

export const clipStartSeconds = (project: Project, clip: Clip): number =>
  ticksToSeconds(clip.start, project.tempo.bpm);
export const clipDurationSeconds = (project: Project, clip: Clip): number =>
  clip.timeBase === 'seconds' ? clip.duration : ticksToSeconds(clip.duration, project.tempo.bpm);

/** Every sounding note in time order. A note starts inside its clip and is cut at the clip's end. */
export function resolveEvents(project: Project): ResolvedEvent[] {
  const { bpm } = project.tempo;
  const events: ResolvedEvent[] = [];
  for (const clip of project.clips) {
    const base = clipStartSeconds(project, clip);
    const toSeconds = (v: number) => (clip.timeBase === 'seconds' ? v : ticksToSeconds(v, bpm));
    for (const n of resolveClipNotes(project, clip)) {
      if (n.start >= clip.duration) continue;
      events.push({
        trackId: clip.trackId,
        clipId: clip.id,
        noteId: n.id,
        start: base + toSeconds(n.start),
        duration: toSeconds(Math.min(n.duration, clip.duration - n.start)),
        pitch: n.pitch,
        velocity: n.velocity,
      });
    }
  }
  return events.sort((a, b) => a.start - b.start);
}

/** Where the last clip ends, seconds. */
export const projectEndSeconds = (project: Project): number =>
  project.clips.reduce(
    (end, c) => Math.max(end, clipStartSeconds(project, c) + clipDurationSeconds(project, c)),
    0,
  );
