import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compile } from '../src/engine/compile.ts';
import { createEngine } from '../src/engine/core/engine.ts';
import { quantizeNotes } from '../src/editor/bottom/quantize.ts';
import type { LiveInput } from '../src/editor/record/live-input.ts';
import { createMidiReader, parseMidi } from '../src/editor/record/midi.ts';
import { createRecorder } from '../src/editor/record/recorder.ts';
import { createSession } from '../src/editor/store/session.ts';
import { createStore, INITIAL_VIEW, type ViewState } from '../src/editor/store/view.ts';
import type { Project } from '../src/project/schema.ts';
import { ticksToSeconds } from '../src/project/time.ts';
import { edit, project } from './helpers.ts';

const SR = 48000;
/** half a second a beat */
const BEAT = SR / 2;

function run(engine: ReturnType<typeof createEngine>, frames: number) {
  const l = new Float32Array(Math.ceil(frames / 128) * 128);
  const r = new Float32Array(l.length);
  for (let i = 0; i < l.length; i += 128) engine.process(l, r, i, 128);
  return l;
}
/** the frames at which silence ends */
function onsets(x: Float32Array): number[] {
  const out: number[] = [];
  let quiet = SR;
  x.forEach((v, i) => {
    if (Math.abs(v) > 1e-5) {
      if (quiet > 1000) out.push(i);
      quiet = 0;
    } else quiet += 1;
  });
  return out;
}

describe('metronome', () => {
  const empty = (p: Project = project('loop')) => {
    const engine = createEngine(SR);
    engine.setPlan(compile(p));
    return engine;
  };
  it('ticks on every beat, on through a loop, and only when it is on', () => {
    const engine = empty();
    engine.setClick(true);
    engine.play({ from: 0, loop: { start: 0, end: 1.5 } });
    const beats = onsets(run(engine, BEAT * 7 + 100));
    expect(beats).toHaveLength(8);
    // the first sample of a sine is zero
    beats.forEach((b, i) => expect(Math.abs(b - i * BEAT)).toBeLessThan(3));

    const off = empty();
    off.play({ from: 0, end: 4 });
    expect(onsets(run(off, BEAT * 4))).toEqual([]);
  });
  it('does not tick while one clip is auditioned or while stopped', () => {
    const engine = empty();
    engine.setClick(true);
    expect(onsets(run(engine, BEAT * 2))).toEqual([]);
    engine.play({ from: 0, end: 4, clipId: 'lead-1' });
    expect(onsets(run(engine, BEAT * 2))).toEqual([]);
  });
  it('counts in: ticks without the click, then the song starts exactly at its place', () => {
    const p = edit(project('loop'), {
      op: 'note.add',
      clipId: 'lead-1',
      pitch: 60,
      start: 960,
      duration: 240,
      velocity: 127,
    });
    const engine = empty(p);
    engine.play({ from: 0.5, countIn: 4 });
    const l = run(engine, BEAT * 2);
    expect(onsets(l)).toHaveLength(2);
    expect(engine.status()).toMatchObject({ playing: true, countingIn: true, started: 0 });
    expect(engine.status().time).toBeCloseTo(-0.5, 2);
    run(engine, BEAT * 2 - l.length + BEAT * 2 + 256);
    expect(engine.status()).toMatchObject({ countingIn: false, started: 1 });
    expect(engine.status().time).toBeCloseTo(0.505, 2);
  });
});

describe('notes played by hand', () => {
  it('sound until they are released, also over an edit and the end of a loop', () => {
    const engine = createEngine(SR);
    const p = project('loop');
    engine.setPlan(compile(p));
    engine.play({ from: 0, loop: { start: 0, end: 1 } });
    engine.noteOn('lead', 60, 100);
    run(engine, SR * 1.5);
    engine.setPlan(compile(edit(p, { op: 'tempo.set', bpm: 121 })));
    run(engine, SR);
    expect(engine.status().voices).toBe(1);
    engine.noteOff('lead', 60);
    run(engine, SR);
    expect(engine.status().voices).toBe(0);
  });
});

/** a recorder over a song at 120 BPM that began to play now; wait until every event is past */
function recording(p: Project, more: { cursor?: number; loop?: number; countIn?: number } = {}) {
  const session = createSession(p);
  const view = createStore<ViewState>({ ...INITIAL_VIEW, trackId: 'lead' });
  const from = ticksToSeconds(more.cursor ?? 0, 120);
  const lead = more.countIn ?? 0;
  const zero = performance.now();
  /** page time of a song position in beats, counted on over the loop */
  const at = (beats: number) => zero + beats * 500;
  const played = (ago = 0) => (performance.now() - zero) / 1000 - ago;
  let clock = 0;
  const recorder = createRecorder(session, view, {
    // the time of the event is what counts, not when it is handled
    songTime: (ago = 0) => {
      const t = from - lead + played(ago);
      return more.loop && t >= more.loop ? t % more.loop : t;
    },
    countingIn: () => clock < lead,
  });
  recorder.start('lead', more.cursor ?? 0);
  const note = (pitch: number, start: number, end: number) => {
    clock = start / 2;
    recorder.noteOn('lead', pitch, 90, at(start));
    recorder.noteOff('lead', pitch, at(end));
  };
  const clips = () => session.current().clips.filter((c) => c.trackId === 'lead');
  return { session, view, recorder, note, clips };
}
/** within half a tick */
const near = (v: number) => expect.closeTo(v, 0) as unknown as number;

describe('recorder', () => {
  // only the test moves the clock: on a busy machine the real one runs on between two calls
  beforeEach(() => void vi.useFakeTimers({ toFake: ['performance', 'setTimeout'] }));
  afterEach(() => void vi.useRealTimers());
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it('puts notes where they were heard, as one undo step, and selects them', async () => {
    const r = recording(project('loop'));
    await wait(420);
    r.note(60, 0.2, 0.4);
    r.note(64, 0.5, 0.75);
    // a draft: already heard, not yet part of the history
    expect(r.clips()[0]!.notes).toHaveLength(2);
    expect(r.session.get().project.clips[0]!.notes).toHaveLength(0);
    r.recorder.finish();
    const { notes } = r.session.get().project.clips[0]!;
    expect(notes).toEqual([
      expect.objectContaining({ pitch: 60, velocity: 90, start: near(192), duration: near(192) }),
      expect.objectContaining({ pitch: 64, start: near(480), duration: near(240) }),
    ]);
    expect(r.view.get()).toMatchObject({ clipId: 'lead-1', noteIds: notes.map((n) => n.id) });
    r.session.undo();
    expect(r.session.current().clips[0]!.notes).toHaveLength(0);
  });

  it('makes a clip of whole bars where there is none, up to the next one', async () => {
    const base = edit(project('loop'), {
      op: 'clip.add',
      id: 'late',
      trackId: 'lead',
      start: 3840 * 3 - 960,
      timeBase: 'ticks',
      duration: 3840,
    });
    const r = recording(base, { cursor: 3840 * 2 });
    await wait(300);
    r.note(60, 0.25, 0.5);
    r.recorder.finish();
    const made = r.clips().find((c) => !['lead-1', 'late'].includes(c.id))!;
    expect(made).toMatchObject({ start: 3840 * 2, duration: 3840 - 960 });
    expect(made.notes[0]!.start).toEqual(near(240));
    expect(r.view.get().clipId).toBe(made.id);
  });

  it('ignores practice during the count-in, but keeps a note just before the start', async () => {
    const p = edit(project('loop'), { op: 'loop.set', enabled: true, start: 0, end: 7680 });
    const r = recording(p, { cursor: 1920, countIn: 0.5, loop: 4 });
    await wait(700);
    r.note(50, 0.1, 0.2);
    r.note(52, 0.5, 0.55);
    r.recorder.noteOff('lead', 50, performance.now());
    expect(r.clips()[0]!.notes).toHaveLength(0);
    // a tenth of a beat early: it was meant for the first beat
    r.note(60, 0.9, 1.2);
    r.recorder.finish();
    expect(r.clips()[0]!.notes).toEqual([expect.objectContaining({ pitch: 60, start: 1920 })]);
  });

  it('a key held over the end of the loop ends with it; the next round adds more', async () => {
    const p = edit(project('loop'), { op: 'loop.set', enabled: true, start: 0, end: 960 });
    const r = recording(p, { loop: 0.5 });
    await wait(900);
    r.note(60, 0.5, 1.25);
    r.note(62, 1.5, 1.6);
    r.recorder.finish();
    const [a, b] = r.session.get().project.clips[0]!.notes;
    expect(a!.start + a!.duration).toBe(960);
    expect(b).toMatchObject({ pitch: 62, start: near(480) });
  });

  it('ends a held key when it finishes, and leaves nothing without notes', async () => {
    const r = recording(project('loop'));
    r.recorder.finish();
    expect(r.session.get().undo).toHaveLength(0);
    r.recorder.start('lead', 0);
    await wait(100);
    r.recorder.noteOn('lead', 60, 90, performance.now() - 50);
    r.recorder.noteOn('bass', 40, 90, performance.now());
    r.recorder.finish();
    expect(r.clips()[0]!.notes).toHaveLength(1);
    expect(r.clips()[0]!.notes[0]!.duration).toBeGreaterThanOrEqual(90);
  });
});

describe('MIDI', () => {
  it('reads notes, a note on without velocity as an off, and skips the rest', () => {
    expect(parseMidi([0x91, 60, 80])).toEqual({ type: 'on', channel: 1, pitch: 60, velocity: 80 });
    expect(parseMidi([0x90, 60, 0])).toEqual({ type: 'off', channel: 0, pitch: 60 });
    expect(parseMidi([0x80, 60, 64])).toEqual({ type: 'off', channel: 0, pitch: 60 });
    expect(parseMidi([0xe0, 0, 64])).toBeNull();
    expect(parseMidi([0xf8])).toBeNull();
  });
  it('the pedal holds notes until it is up; all notes off lets go', () => {
    const log: string[] = [];
    const live: LiveInput = {
      press: (s) => log.push(`+${s}`),
      release: (s) => log.push(`-${s}`),
      releaseAll: (s) => log.push(`!${s}`),
    };
    const read = createMidiReader(live, 'a');
    read([0xb0, 64, 127], 0);
    read([0x90, 60, 80], 0);
    read([0x80, 60, 0], 0);
    read([0x90, 62, 80], 0);
    expect(log).toEqual(['+midi/a/0/60', '+midi/a/0/62']);
    read([0xb0, 64, 0], 0);
    expect(log.slice(2)).toEqual(['-midi/a/0/60']);
    read([0xb0, 123, 0], 0);
    expect(log.at(-1)).toBe('!midi/a/0/');
  });
});

describe('quantize', () => {
  const p = edit(
    project('loop'),
    ...[250, 700, 7650].map((start, i) => ({
      op: 'note.add' as const,
      clipId: 'lead-1',
      id: `n${i}`,
      pitch: 60,
      start,
      duration: 100,
      velocity: 90,
    })),
  );
  const starts = (grid: number, strength: number) => {
    const clip = p.clips[0]!;
    const commands = quantizeNotes(p, clip, clip.notes, grid, strength);
    return commands.length
      ? edit(p, ...commands).clips[0]!.notes.map((n) => n.start)
      : clip.notes.map((n) => n.start);
  };
  it('moves to the grid, part of the way, and never out of the clip', () => {
    expect(starts(240, 1)).toEqual([240, 720, 7650]);
    expect(starts(240, 0.5)).toEqual([245, 710, 7650]);
    expect(starts(320, 1)).toEqual([320, 640, 7650]);
    expect(starts(0, 1)).toEqual([250, 700, 7650]);
  });
});
