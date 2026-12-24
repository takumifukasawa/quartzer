import type { PlayOptions, PlayRange } from '../core/engine.ts';
import type { Plan } from '../core/plan.ts';
import { createSender } from './sample-link.ts';
import { type FromEngine, PROCESSOR, type ToEngine } from './messages.ts';
// oxlint-disable-next-line import/default -- Vite makes the default export of `?url`
import processorUrl from './processor.ts?worker&url';

export type PlayerState = {
  /** `idle` until the first user action: browsers allow no sound before it */
  audio: 'idle' | 'starting' | 'ready' | 'failed';
  playing: boolean;
  error: string | null;
};
export type Levels = { tracks: Record<string, number>; master: number };

export type Player = {
  setPlan: (plan: Plan) => void;
  play: (options: PlayOptions) => Promise<void>;
  stop: () => void;
  setRange: (range: PlayRange) => void;
  preview: (trackId: string, pitch: number, velocity: number, seconds?: number) => Promise<void>;
  setClick: (on: boolean) => void;
  /** a note played by hand, until `noteOff` */
  noteOn: (trackId: string, pitch: number, velocity: number) => Promise<void>;
  noteOff: (trackId: string, pitch: number) => Promise<void>;
  /** plays finished audio (a candidate) instead of the project */
  playBuffer: (
    left: Float32Array<ArrayBuffer>,
    right: Float32Array<ArrayBuffer>,
    sampleRate: number,
    gain: number,
  ) => Promise<void>;
  /** what is heard now, seconds; null when stopped */
  position: () => number | null;
  /** the same some seconds `ago`; before the start position during a count-in */
  songTime: (ago?: number) => number | null;
  countingIn: () => boolean;
  /** highest levels since the last call, linear */
  takeLevels: () => Levels;
  stats: () => { voices: number; started: number };
  get: () => PlayerState;
  subscribe: (listener: () => void) => () => void;
};

/** Playback in the page: owns the AudioContext and talks to the engine on the audio thread. */
export function createPlayer(): Player {
  let context: AudioContext | null = null;
  let node: AudioWorkletNode | null = null;
  let starting: Promise<AudioWorkletNode> | null = null;
  let plan: Plan | null = null;
  let status: FromEngine | null = null;
  let loop: PlayOptions['loop'];
  let source: { node: AudioBufferSourceNode; gain: GainNode } | null = null;
  let id = 0;
  let click = false;
  let forThread = createSender();
  let levels: Levels = { tracks: {}, master: 0 };
  let state: PlayerState = { audio: 'idle', playing: false, error: null };
  const listeners = new Set<() => void>();
  const setState = (next: Partial<PlayerState>) => {
    state = { ...state, ...next };
    for (const l of listeners) l();
  };
  const send = (message: ToEngine) => node?.port.postMessage(message);

  const onStatus = (s: FromEngine) => {
    status = s;
    for (const [track, peak] of Object.entries(s.trackPeaks))
      levels.tracks[track] = Math.max(levels.tracks[track] ?? 0, peak);
    levels.master = Math.max(levels.master, s.masterPeak);
    // a status from before the last play or stop says nothing about it
    if (s.id === id && s.playing !== state.playing) setState({ playing: s.playing });
  };

  const start = async (): Promise<AudioWorkletNode> => {
    setState({ audio: 'starting', error: null });
    try {
      context ??= new AudioContext({ latencyHint: 'interactive' });
      await context.resume();
      await context.audioWorklet.addModule(processorUrl);
      const made = new AudioWorkletNode(context, PROCESSOR, {
        numberOfInputs: 0,
        outputChannelCount: [2],
      });
      made.port.onmessage = (e: MessageEvent<FromEngine>) => onStatus(e.data);
      made.onprocessorerror = () => {
        node = null;
        starting = null;
        setState({ audio: 'failed', playing: false, error: 'The sound engine stopped' });
      };
      made.connect(context.destination);
      node = made;
      // a new thread has no sounds yet
      forThread = createSender();
      if (plan) send({ type: 'plan', plan: forThread(plan) });
      send({ type: 'click', on: click });
      setState({ audio: 'ready' });
      return made;
    } catch (e) {
      starting = null;
      setState({ audio: 'failed', error: e instanceof Error ? e.message : String(e) });
      throw e;
    }
  };
  const ready = async () => {
    starting ??= start();
    await starting;
    if (context?.state !== 'running') await context?.resume();
  };

  const songTime = (ago = 0) => {
    if (!context || !status?.playing || !state.playing || status.id !== id) return null;
    const heard = context.currentTime - (context.outputLatency || 0) - ago;
    const time = status.time + (heard - status.at);
    if (!loop) return time;
    if (time >= loop.end && status.time <= loop.end)
      return loop.start + ((time - loop.start) % (loop.end - loop.start));
    // the engine is back at the start while the end is still on its way to the ear
    if (status.looped && time < loop.start) return time + loop.end - loop.start;
    return time;
  };
  /** Sends once there is sound. Messages keep their order, so a note off comes after its on. */
  const sendReady = async (message: ToEngine) => {
    try {
      await ready();
    } catch {
      // `state.error` has the reason
      return;
    }
    send(message);
  };

  const stopSource = () => {
    if (!source || !context) return;
    const now = context.currentTime;
    source.gain.gain.setValueAtTime(source.gain.gain.value, now);
    source.gain.gain.linearRampToValueAtTime(0, now + 0.01);
    source.node.stop(now + 0.015);
    source = null;
  };

  return {
    setPlan: (next) => {
      plan = next;
      if (node) send({ type: 'plan', plan: forThread(next) });
    },
    play: async (options) => {
      const request = ++id;
      setState({ playing: true });
      try {
        await ready();
      } catch {
        // `state.error` has the reason
        if (request === id) setState({ playing: false });
        return;
      }
      if (request !== id) return;
      stopSource();
      loop = options.loop;
      send({ type: 'play', id, options });
    },
    stop: () => {
      id += 1;
      stopSource();
      send({ type: 'stop', id });
      setState({ playing: false });
    },
    setRange: (range) => {
      loop = range.loop;
      send({ type: 'range', range });
    },
    preview: (trackId, pitch, velocity, seconds = 0.25) =>
      sendReady({ type: 'preview', trackId, pitch, velocity, seconds }),
    setClick: (on) => {
      click = on;
      send({ type: 'click', on });
    },
    noteOn: (trackId, pitch, velocity) => sendReady({ type: 'noteOn', trackId, pitch, velocity }),
    noteOff: (trackId, pitch) => sendReady({ type: 'noteOff', trackId, pitch }),
    playBuffer: async (left, right, sampleRate, gain) => {
      const request = ++id;
      try {
        await ready();
      } catch {
        return;
      }
      if (request !== id || !context) return;
      stopSource();
      send({ type: 'stop', id });
      setState({ playing: false });
      const buffer = context.createBuffer(2, left.length, sampleRate);
      buffer.copyToChannel(left, 0);
      buffer.copyToChannel(right, 1);
      const level = context.createGain();
      level.gain.value = gain;
      level.connect(context.destination);
      const player = context.createBufferSource();
      player.buffer = buffer;
      player.connect(level);
      player.onended = () => level.disconnect();
      player.start();
      source = { node: player, gain: level };
    },
    position: () => {
      const time = songTime();
      return time === null ? null : Math.max(0, time);
    },
    songTime,
    countingIn: () => status?.id === id && status.countingIn,
    takeLevels: () => {
      const out = levels;
      levels = { tracks: {}, master: 0 };
      return out;
    },
    stats: () => ({ voices: status?.voices ?? 0, started: status?.started ?? 0 }),
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
