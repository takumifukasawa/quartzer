import type { Note, Clip, Project } from '../../project/schema.ts';
import { ticksToSeconds } from '../../project/time.ts';
import { samplePeaks, wavePath } from '../sample-peaks.ts';

/** with more notes than this each one is too narrow for a picture */
const MOST = 32;

/** The sounds of a sampler's clip where they play, or null when its notes say more. */
export function clipWave(project: Project, clip: Clip, notes: readonly Note[]): string | null {
  const device = project.devices.find((d) => d.trackId === clip.trackId && d.type === 'sampler');
  const sample = project.samples.find((s) => s.id === device?.sampleId);
  if (!device || !sample || !notes.length || notes.length > MOST) return null;
  const p = device.params;
  const [start, end] = [Number(p.start), Number(p.end)];
  if (end <= start) return null;
  const { bpm } = project.tempo;
  const seconds = (v: number) => (clip.timeBase === 'ticks' ? ticksToSeconds(v, bpm) : v);
  const unit = clip.duration / seconds(clip.duration);
  const peaks = samplePeaks(sample);
  return notes
    .map((n) => {
      const speed = 2 ** ((n.pitch - Number(p.root) + Number(p.tune)) / 12);
      const all = ((end - start) * sample.frames) / sample.rate / speed;
      const held = seconds(n.duration);
      // a loop fills the note: only its first round is drawn
      const shown = p.mode === 'one-shot' ? all : Math.min(all, held);
      const share = ((end - start) * shown) / all;
      const [from, to] = p.direction === 'reverse' ? [end, end - share] : [start, start + share];
      return wavePath(peaks, from, to, { x: n.start, width: shown * unit, height: 1 });
    })
    .join('');
}
