import { useEffect, useRef, useState } from 'react';
import { compile } from '../../engine/compile.ts';
import type { RenderedFile } from '../../engine/live/renderer.ts';
import { clipDurationSeconds, clipStartSeconds } from '../../procedural/resolve.ts';
import { variationCandidates, withValues } from '../../procedural/variation.ts';
import type { Clip, Project, VariationGenerator, VariationValue } from '../../project/schema.ts';
import { type App, useApp } from '../app.ts';

/** The clip heard with other device values, with its tail, at the master volume. */
export async function renderWith(
  app: App,
  project: Project,
  clip: Clip,
  values: readonly VariationValue[],
): Promise<RenderedFile> {
  const start = clipStartSeconds(project, clip);
  const [file] = await app.render({
    plan: compile(withValues(project, values)),
    sampleRate: 48000,
    start,
    end: start + clipDurationSeconds(project, clip),
    mode: 'one-shot',
    trackIds: [clip.trackId],
    clipId: clip.id,
    trim: true,
  });
  if (!file) throw new Error('Nothing was rendered');
  return file;
}

export type RenderedSet = {
  files: RenderedFile[] | null;
  error: string | null;
  /** something has changed since these were rendered */
  stale: boolean;
};

/** Renders the candidates again a moment after anything they depend on has changed. */
export function useCandidates(
  project: Project,
  clip: Clip | undefined,
  generator: VariationGenerator,
): RenderedSet {
  const app = useApp();
  const [result, setResult] = useState<Omit<RenderedSet, 'stale'> & { key: string }>({
    files: null,
    error: null,
    key: '',
  });
  const latest = useRef({ project, clip, generator });
  useEffect(() => {
    latest.current = { project, clip, generator };
  });
  const own = project.generators.filter((g) => g.type !== 'variation' && g.clipId === clip?.id);
  const key = JSON.stringify([
    project.seed,
    project.tempo,
    project.master,
    clip,
    own,
    project.tracks.find((t) => t.id === generator.trackId),
    project.devices.filter((d) => d.trackId === generator.trackId),
    project.automation.filter((l) => l.trackId === generator.trackId),
    generator.id,
    generator.seed,
    generator.items,
  ]);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      const now = latest.current;
      if (!now.clip || !now.generator.items.length)
        return setResult({ files: null, error: null, key });
      const { clip: target } = now;
      try {
        const files = await Promise.all(
          variationCandidates(now.project, now.generator).map((c) =>
            renderWith(app, now.project, target, c.values),
          ),
        );
        if (live) setResult({ files, error: null, key });
      } catch (e) {
        if (live)
          setResult({ files: null, error: e instanceof Error ? e.message : String(e), key });
      }
    }, 200);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [app, key]);
  return { files: result.files, error: result.error, stale: result.key !== key };
}

/**
 * Gains that make the loudest 50 ms of every file equally loud without clipping any of them.
 * For listening only: files are written as they are.
 */
export function matchedGains(files: readonly RenderedFile[]): number[] {
  const usable = files.filter((f) => !f.analysis.silent);
  const target = Math.min(...usable.map((f) => f.analysis.loudestDb - f.analysis.peakDb)) - 1;
  return files.map((f) =>
    f.analysis.silent || !Number.isFinite(target)
      ? 1
      : 10 ** ((target - f.analysis.loudestDb) / 20),
  );
}
