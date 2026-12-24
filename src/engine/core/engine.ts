import { dbToGain } from '../dsp/math.ts';
import { BLOCK, type Channel, createChannel, LIVE } from './channel.ts';
import type { Fit } from './effects/shared.ts';
import { createMetronome, framesPerBeat } from './metronome.ts';
import type { Plan, PlanEvent, PlanTrack } from './plan.ts';

export type PlayOptions = {
  /** seconds */
  from: number;
  loop?: { start: number; end: number } | undefined;
  /** playback stops here when it does not loop, seconds */
  end?: number | undefined;
  /** only these tracks, whatever their mute and solo */
  trackIds?: readonly string[] | undefined;
  /** only the notes of this clip */
  clipId?: string | undefined;
  /** beats that tick before the song moves on from `from` */
  countIn?: number | undefined;
};
export type PlayRange = Pick<PlayOptions, 'loop' | 'end'>;
export type EngineStatus = {
  playing: boolean;
  /** song position, seconds; before `from` during a count-in */
  time: number;
  countingIn: boolean;
  /** the loop has come round at least once: before its start means near its end */
  looped: boolean;
  voices: number;
  /** notes started since the engine was created */
  started: number;
  /** highest levels since the last status: the tracks in order, and the master */
  trackPeaks: Record<string, number>;
  masterPeak: number;
};

export type Engine = {
  setPlan: (plan: Plan) => void;
  play: (options: PlayOptions) => void;
  /** another loop or end while playing */
  setRange: (range: PlayRange) => void;
  stop: () => void;
  /** ticks on the beats while the project plays */
  setClick: (on: boolean) => void;
  /** a note played by hand: it sounds until `noteOff` */
  noteOn: (trackId: string, pitch: number, velocity: number) => void;
  noteOff: (trackId: string, pitch: number) => void;
  /** one note through a track's devices, also while stopped */
  preview: (trackId: string, pitch: number, velocity: number, seconds: number) => void;
  /** writes `n` samples from `at` */
  process: (l: Float32Array, r: Float32Array, at: number, n: number) => void;
  status: () => EngineStatus;
};

type Scheduled = { frame: number; frames: number; event: PlanEvent; channel: Channel };
type Transport = {
  loop: { start: number; end: number } | null;
  end: number;
  trackIds: ReadonlySet<string> | null;
  clipId: string | null;
  /** frames of the count-in that are still to come */
  lead: number;
  /** how often the loop has come round */
  laps: number;
  /** playback began at the start of the loop */
  whole: boolean;
  /** notes that are already under way at the start position are still to be started */
  joining: boolean;
};

const FADE_SECONDS = 0.01;

/**
 * The whole sound engine, one sample-accurate clock for playback and export. It knows nothing of
 * the browser: the audio thread, the export worker and the command line all call `process`.
 */
export function createEngine(sampleRate: number): Engine {
  let plan: Plan = { bpm: 120, masterGain: 0, tracks: [] };
  let channels = new Map<string, Channel>();
  let timeline: Scheduled[] = [];
  let next = 0;
  let frame = 0;
  let transport: Transport | null = null;
  let started = 0;
  let masterPeak = 0;
  let master = NaN;
  let quietFrames = Infinity;
  let click = false;
  const metronome = createMetronome(sampleRate);
  /** a stop or a jump: the sound fades out, then everything restarts clean */
  let fade: { left: number; then: PlayOptions | null } | null = null;
  const fadeFrames = Math.round(FADE_SECONDS * sampleRate);
  const toFrame = (seconds: number) => Math.round(seconds * sampleRate);

  const seekTimeline = () => {
    let lo = 0;
    let hi = timeline.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((timeline[mid] as Scheduled).frame < frame) lo = mid + 1;
      else hi = mid;
    }
    next = lo;
  };
  const buildTimeline = () => {
    timeline = [];
    for (const t of plan.tracks) {
      const channel = channels.get(t.id);
      if (!channel || (transport?.trackIds && !transport.trackIds.has(t.id))) continue;
      for (const event of t.events) {
        if (transport?.clipId && transport.clipId !== event.clipId) continue;
        timeline.push({
          frame: toFrame(event.start),
          frames: Math.max(1, toFrame(event.duration)),
          event,
          channel,
        });
      }
    }
    timeline.sort((a, b) => a.frame - b.frame);
    seekTimeline();
  };
  const loopFrames = (loop: PlayOptions['loop']) => {
    if (!loop) return null;
    const start = toFrame(loop.start);
    // rounded as the notes are: one at the very end stays outside
    const end = toFrame(loop.end);
    return end > start ? { start, end } : null;
  };

  const begin = (o: PlayOptions) => {
    transport = {
      loop: loopFrames(o.loop),
      end: o.end === undefined ? Infinity : toFrame(o.end),
      trackIds: o.trackIds ? new Set(o.trackIds) : null,
      clipId: o.clipId ?? null,
      lead: Math.round((o.countIn ?? 0) * framesPerBeat(plan.bpm, sampleRate)),
      laps: 0,
      whole: !!o.loop && toFrame(o.from) === toFrame(o.loop.start),
      joining: true,
    };
    frame = toFrame(o.from);
    buildTimeline();
  };
  const reset = () => {
    channels = new Map(plan.tracks.map((t) => [t.id, createChannel(sampleRate, t)]));
    master = NaN;
    metronome.reset();
  };
  /** nothing sounds, not even an echo: a restart needs no fade */
  const silent = () => !transport && quietFrames > sampleRate * 0.05;

  const isAudible = (t: PlanTrack) =>
    transport?.trackIds ? transport.trackIds.has(t.id) : t.audible;

  const fit: Fit = (hz) => {
    const loop = transport?.loop;
    if (!loop || hz <= 0) return hz;
    const seconds = (loop.end - loop.start) / sampleRate;
    return Math.max(1, Math.round(hz * seconds)) / seconds;
  };
  fit.lap = () => {
    if (!transport?.loop || transport.lead > 0) return null;
    const { loop, laps, whole } = transport;
    return { index: laps, frames: loop.end - loop.start, whole: whole || laps > 0 };
  };
  fit.phase = (hz) => {
    if (!transport) return null;
    const cycles = ((frame - transport.lead - (transport.loop?.start ?? 0)) / sampleRate) * hz;
    return cycles - Math.floor(cycles);
  };

  /** at most BLOCK samples with no transport event inside */
  const renderBlock = (l: Float32Array, r: Float32Array, at: number, n: number) => {
    const time = frame / sampleRate;
    for (const t of plan.tracks) channels.get(t.id)?.mixInto(l, r, at, n, time, isAudible(t), fit);
    const to = dbToGain(plan.masterGain);
    const from = Number.isNaN(master) ? to : master;
    master = from + (to - from) * 0.13;
    let level = 0;
    for (let i = 0; i < n; i++) {
      let g = from + ((master - from) * i) / n;
      if (fade) g *= Math.max(0, (fade.left - i) / fadeFrames);
      const a = (l[at + i] as number) * g;
      const b = (r[at + i] as number) * g;
      l[at + i] = a;
      r[at + i] = b;
      level = Math.max(level, Math.abs(a), Math.abs(b));
    }
    masterPeak = Math.max(masterPeak, level);
    quietFrames = level < 0.0001 ? quietFrames + n : 0;
  };

  const startDue = (limit: number) => {
    while (next < timeline.length && (timeline[next] as Scheduled).frame <= frame) {
      const { frames, event, channel } = timeline[next] as Scheduled;
      channel.start(event, Math.min(frames, limit - frame));
      started += 1;
      next += 1;
    }
  };

  /** a recording is heard from the middle when playback starts there */
  const join = (limit: number) => {
    for (const { frame: from, frames, event, channel } of timeline) {
      if (from >= frame) break;
      channel.chase(event, Math.min(from + frames, limit) - frame, frame - from);
    }
  };

  const position = (): Pick<EngineStatus, 'playing' | 'countingIn' | 'looped' | 'time'> => {
    // while the old sound fades out, what was asked for last already counts
    if (fade?.then) {
      const { from, countIn = 0 } = fade.then;
      const time = from - (countIn * framesPerBeat(plan.bpm, sampleRate)) / sampleRate;
      return { playing: true, countingIn: countIn > 0, looped: false, time };
    }
    return {
      playing: transport !== null && !fade,
      countingIn: transport !== null && transport.lead > 0,
      looped: transport !== null && transport.laps > 0,
      time: (frame - (transport?.lead ?? 0)) / sampleRate,
    };
  };

  return {
    setPlan: (p) => {
      // the position stays on the same beat when the tempo changes
      if (transport && p.bpm !== plan.bpm) {
        const ratio = plan.bpm / p.bpm;
        frame = Math.round(frame * ratio);
        transport.lead = Math.round(transport.lead * ratio);
        if (transport.loop)
          transport.loop = {
            start: Math.round(transport.loop.start * ratio),
            end: Math.round(transport.loop.end * ratio),
          };
        if (Number.isFinite(transport.end)) transport.end = Math.round(transport.end * ratio);
      }
      plan = p;
      const kept = new Map<string, Channel>();
      for (const t of p.tracks) {
        const channel = channels.get(t.id);
        if (channel) channel.update(t);
        kept.set(t.id, channel ?? createChannel(sampleRate, t));
      }
      channels = kept;
      if (transport) buildTimeline();
    },
    play: (options) => {
      if (silent() && !fade) {
        reset();
        begin(options);
      } else fade = { left: fade?.left ?? fadeFrames, then: options };
    },
    setRange: ({ loop, end }) => {
      if (!transport) return;
      transport.loop = loopFrames(loop);
      transport.end = end === undefined ? Infinity : toFrame(end);
    },
    stop: () => {
      fade = { left: fade?.left ?? fadeFrames, then: null };
    },
    setClick: (on) => {
      click = on;
    },
    noteOn: (trackId, pitch, velocity) => {
      const event = { clipId: '', start: 0, duration: 0, pitch, velocity, noiseSeed: pitch + 1 };
      channels.get(trackId)?.start({ ...event, key: `${LIVE}${pitch}` }, Infinity);
    },
    noteOff: (trackId, pitch) => channels.get(trackId)?.release(`${LIVE}${pitch}`),
    preview: (trackId, pitch, velocity, seconds) => {
      const key = `preview/${trackId}/${pitch}`;
      const event = {
        key,
        clipId: '',
        start: 0,
        duration: seconds,
        pitch,
        velocity,
        noiseSeed: pitch + 1,
      };
      channels.get(trackId)?.start(event, toFrame(seconds));
    },
    process: (l, r, at, n) => {
      l.fill(0, at, at + n);
      r.fill(0, at, at + n);
      let done = 0;
      while (done < n) {
        let size = Math.min(BLOCK, n - done);
        if (fade) size = Math.min(size, fade.left);
        // a frame before the start of the song or loop while it counts in
        const lead = transport && !fade ? transport.lead : 0;
        if (transport && !fade && lead > 0) size = Math.min(size, lead);
        else if (transport && !fade) {
          const loop = transport.loop;
          if (loop && frame === loop.end) {
            frame = loop.start;
            transport.laps += 1;
            seekTimeline();
          }
          const looping = loop !== null && frame < loop.end;
          const limit = looping ? loop.end : transport.end;
          if (!looping && frame >= transport.end) transport = null;
          else {
            if (transport.joining) join(limit);
            transport.joining = false;
            startDue(limit);
            const upcoming = timeline[next]?.frame ?? Infinity;
            size = Math.min(size, limit - frame, upcoming - frame);
            // a loop end that was moved closer also ends the notes that are already sounding
            if (looping && loop.end - frame <= BLOCK)
              for (const c of channels.values()) c.gateAll(loop.end - frame);
          }
        }
        if (transport && !fade && !transport.clipId && (click || lead > 0))
          size = Math.min(size, metronome.at(frame - lead, plan.bpm));
        renderBlock(l, r, at + done, size);
        metronome.mixInto(l, r, at + done, size);
        if (transport && lead > 0) transport.lead -= size;
        else if (transport) frame += size;
        done += size;
        if (fade) {
          fade.left -= size;
          if (fade.left <= 0) {
            const { then } = fade;
            fade = null;
            transport = null;
            reset();
            if (then) begin(then);
          }
        }
      }
    },
    status: () => {
      const trackPeaks: Record<string, number> = {};
      let voices = 0;
      for (const [id, c] of channels) {
        trackPeaks[id] = c.takePeak();
        voices += c.voices();
      }
      const peak = masterPeak;
      masterPeak = 0;
      return {
        ...position(),
        voices,
        started,
        trackPeaks,
        masterPeak: peak,
      };
    },
  };
}
