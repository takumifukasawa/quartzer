import { createEngine } from './core/engine.ts';
import { EFFECTS } from './core/effects.ts';
import { INSTRUMENTS } from './core/instruments.ts';
import type { Plan } from './core/plan.ts';

export type RenderMode = 'one-shot' | 'loop';
export type RenderRequest = {
  plan: Plan;
  sampleRate: number;
  /** seconds, start included and end excluded */
  start: number;
  end: number;
  /** `one-shot`: the range and its tail. `loop`: exactly the range, with the tail of the pass before. */
  mode: RenderMode;
  /** one file per track, before the master volume, instead of the mix */
  stems?: boolean | undefined;
  /** only these tracks; for the mix this also ignores mute and solo */
  trackIds?: readonly string[] | undefined;
  clipId?: string | undefined;
  /** cut silence (below -80 dB) at the end of a one-shot */
  trim?: boolean | undefined;
};
export type Rendered = { trackId: string | null; left: Float32Array; right: Float32Array };

export const MAX_RENDER_SECONDS = 600;
const TRIM_LEVEL = 0.0001;
const CHUNK = 4096;

/** Seconds until the tracks are silent after their last note ends. */
export function tailSeconds(plan: Plan, trackIds?: readonly string[]): number {
  let longest = 0;
  for (const t of plan.tracks) {
    if (trackIds && !trackIds.includes(t.id)) continue;
    let tail = t.instrument
      ? (INSTRUMENTS[t.instrument.type]?.tail(t.instrument.params, t.events, t.instrument.sounds) ??
        0)
      : 0;
    for (const e of t.effects) if (e.enabled) tail += EFFECTS[e.type]?.tail(e.params) ?? 0;
    longest = Math.max(longest, tail);
  }
  return Math.min(60, longest);
}

function renderPass(
  r: RenderRequest,
  frames: number,
  tail: number,
  trackIds?: readonly string[],
  plan = r.plan,
): { left: Float32Array; right: Float32Array } {
  const engine = createEngine(r.sampleRate);
  engine.setPlan(plan);
  const loop = r.mode === 'loop';
  engine.play({
    from: r.start,
    loop: loop ? { start: r.start, end: r.end } : undefined,
    end: loop ? undefined : r.end,
    trackIds,
    clipId: r.clipId,
  });
  if (loop) {
    // play the loop until the echoes of earlier passes are all there
    const moving = plan.tracks.some((t) => t.effects.some((e) => Object.keys(e.curves).length));
    // an automated movement needs a second round to find its way back to the start (`wholeLaps`)
    const passes = Math.max(moving ? 2 : 0, Math.ceil(tail / (frames / r.sampleRate)));
    const a = new Float32Array(CHUNK);
    const b = new Float32Array(CHUNK);
    for (let left = passes * frames; left > 0; left -= CHUNK)
      engine.process(a, b, 0, Math.min(CHUNK, left));
  }
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let at = 0; at < frames; at += CHUNK)
    engine.process(left, right, at, Math.min(CHUNK, frames - at));
  return { left, right };
}

/** Length without the silence at the end, and a short fade over the cut. */
function trimEnd(files: Rendered[], atLeast: number, sampleRate: number): Rendered[] {
  let last = 0;
  for (const f of files)
    for (let i = f.left.length - 1; i > last; i--)
      if (
        Math.abs(f.left[i] as number) > TRIM_LEVEL ||
        Math.abs(f.right[i] as number) > TRIM_LEVEL
      ) {
        last = i;
        break;
      }
  const total = files[0]?.left.length ?? 0;
  const fade = Math.round(0.005 * sampleRate);
  const length = Math.min(total, Math.max(atLeast, last + 1 + fade));
  return files.map((f) => {
    const cut = { ...f, left: f.left.slice(0, length), right: f.right.slice(0, length) };
    for (let i = 0; i < Math.min(fade, length); i++) {
      const at = length - 1 - i;
      cut.left[at] = ((cut.left[at] as number) * i) / fade;
      cut.right[at] = ((cut.right[at] as number) * i) / fade;
    }
    return cut;
  });
}

/** The mix, or the stems, of a range. Every file has the same start and length. */
export function render(r: RenderRequest): Rendered[] {
  const seconds = r.end - r.start;
  if (!(seconds > 0)) throw new RangeError('The range is empty');
  const tracks = r.trackIds ?? r.plan.tracks.map((t) => t.id);
  const tail = tailSeconds(r.plan, tracks);
  const total = seconds + (r.mode === 'loop' ? 0 : tail);
  if (total > MAX_RENDER_SECONDS)
    throw new RangeError(`The range is longer than ${MAX_RENDER_SECONDS / 60} minutes`);
  const start = Math.round(r.start * r.sampleRate);
  const frames = Math.round((r.start + total) * r.sampleRate) - start;
  if (frames < 1) throw new RangeError('The range is empty');
  const files: Rendered[] = r.stems
    ? tracks.map((id) => ({
        trackId: id,
        ...renderPass(r, frames, tail, [id], { ...r.plan, masterGain: 0 }),
      }))
    : [{ trackId: null, ...renderPass(r, frames, tail, r.trackIds) }];
  return r.mode === 'one-shot' && r.trim ? trimEnd(files, 1, r.sampleRate) : files;
}
