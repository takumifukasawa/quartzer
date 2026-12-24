import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { analyze, warnings } from '../engine/analyze.ts';
import { compile } from '../engine/compile.ts';
import { render, type RenderMode } from '../engine/render.ts';
import { encodeWav } from '../engine/wav.ts';
import { clipDurationSeconds, clipStartSeconds, projectEndSeconds } from '../procedural/resolve.ts';
import type { Project } from '../project/schema.ts';
import { ticksToSeconds } from '../project/time.ts';
import { type Args, text, UsageError } from './args.ts';

function rangeOf(project: Project, a: Args): { start: number; end: number; mode: RenderMode } {
  const range = text(a, 'range') ?? 'project';
  const clipId = text(a, 'clip');
  if (clipId) {
    const clip = project.clips.find((c) => c.id === clipId);
    if (!clip) throw new UsageError(`clip "${clipId}" does not exist`);
    const start = clipStartSeconds(project, clip);
    return { start, end: start + clipDurationSeconds(project, clip), mode: 'one-shot' };
  }
  if (range === 'project') return { start: 0, end: projectEndSeconds(project), mode: 'one-shot' };
  const { bpm } = project.tempo;
  if (range === 'loop')
    return {
      start: ticksToSeconds(project.loop.start, bpm),
      end: ticksToSeconds(project.loop.end, bpm),
      mode: 'loop',
    };
  const m = /^(\d+(?:\.\d+)?)\.\.(\d+(?:\.\d+)?)$/.exec(range);
  if (!m) throw new UsageError('--range is project, loop or <start>..<end> in seconds');
  return { start: Number(m[1]), end: Number(m[2]), mode: 'one-shot' };
}

/** Renders without a browser and reports what the files contain. */
export async function renderCommand(project: Project, a: Args) {
  const { start, end, mode } = rangeOf(project, a);
  const given = text(a, 'mode');
  if (given && given !== 'loop' && given !== 'one-shot')
    throw new UsageError('--mode is loop or one-shot');
  const sampleRate = Number(text(a, 'rate') ?? 48000);
  if (sampleRate !== 48000 && sampleRate !== 44100)
    throw new UsageError('--rate is 48000 or 44100');
  const trackIds = text(a, 'tracks')?.split(',');
  for (const id of trackIds ?? [])
    if (!project.tracks.some((t) => t.id === id))
      throw new UsageError(`track "${id}" does not exist`);
  const stems = a.flags.has('stems');
  const files = render({
    plan: compile(project),
    sampleRate,
    start,
    end,
    mode: (given as RenderMode | undefined) ?? mode,
    stems,
    trackIds,
    clipId: text(a, 'clip'),
    trim: true,
  });
  const out = text(a, 'out');
  const reports = [];
  for (const f of files) {
    const analysis = analyze(f.left, f.right, sampleRate);
    const path =
      out && (stems ? join(dirname(out), `${basename(out, extname(out))}-${f.trackId}.wav`) : out);
    if (path) {
      if (existsSync(path) && !a.flags.has('force'))
        throw new UsageError(`${path} exists; use --force to overwrite it`);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, encodeWav(f.left, f.right, sampleRate));
    }
    reports.push({
      ...(f.trackId ? { trackId: f.trackId } : {}),
      ...(path ? { path } : {}),
      ...analysis,
      warnings: warnings(analysis),
    });
  }
  return { range: { start, end }, sampleRate, files: reports };
}
