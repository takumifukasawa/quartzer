// oxlint-disable-next-line import/default -- Vite makes the default export of `?url`
import captureUrl from '../../engine/live/capture.ts?worker&url';
import { createStore, type Store } from '../store/view.ts';
import { createCollector, type Take } from './take.ts';

export type MicrophoneState = {
  status: 'idle' | 'asking' | 'recording';
  error: string | null;
  seconds: number;
  /** highest level of the last moment, linear */
  level: number;
};
export type Microphone = {
  store: Pick<Store<MicrophoneState>, 'get' | 'subscribe'>;
  /** asks for permission, then records until `stop`; null when nothing was recorded */
  record: () => Promise<Take | null>;
  stop: () => void;
};

const IDLE: MicrophoneState = { status: 'idle', error: null, seconds: 0, level: 0 };

const reason = (e: unknown): string => {
  const name = e instanceof Error ? e.name : '';
  if (name === 'NotAllowedError')
    return 'The microphone was refused. Allow it in the settings of the browser or the system, then try again';
  if (name === 'NotFoundError') return 'There is no microphone';
  if (name === 'NotReadableError') return 'The microphone is in use by another program';
  return e instanceof Error ? e.message : String(e);
};

/** One recording from the microphone. It is only open while it records. */
export function createMicrophone(): Microphone {
  const store = createStore<MicrophoneState>(IDLE);
  let end: (() => void) | null = null;
  return {
    store,
    stop: () => end?.(),
    record: async () => {
      if (store.get().status !== 'idle') return null;
      store.set({ ...IDLE, status: 'asking' });
      let stopped = false;
      const over = new Promise<void>((resolve) => {
        end = () => {
          stopped = true;
          resolve();
        };
      });
      let stream: MediaStream | null = null;
      let context: AudioContext | null = null;
      try {
        // what is made for calls spoils music and noises
        const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
        stream = await navigator.mediaDevices.getUserMedia({ audio });
        if (stopped) return null;
        context = new AudioContext();
        await context.audioWorklet.addModule(captureUrl);
        const node = new AudioWorkletNode(context, 'quartzer-capture', { numberOfOutputs: 0 });
        const collector = createCollector(context.sampleRate);
        let level = 0;
        let shown = 0;
        node.port.onmessage = ({ data }: MessageEvent<Float32Array[]>) => {
          if (stopped) return;
          for (const c of data) for (const x of c) level = Math.max(level, Math.abs(x));
          if (!collector.add(data)) end?.();
          const seconds = collector.seconds();
          if (seconds - shown < 0.05) return;
          shown = seconds;
          store.set({ seconds, level });
          level = 0;
        };
        // unplugged, or taken away in the browser
        for (const track of stream.getAudioTracks()) track.onended = () => end?.();
        context.createMediaStreamSource(stream).connect(node);
        store.set({ status: 'recording' });
        await over;
        return collector.seconds() > 0 ? collector.take() : null;
      } catch (e) {
        store.set({ error: reason(e) });
        return null;
      } finally {
        end = null;
        for (const track of stream?.getTracks() ?? []) track.stop();
        void context?.close();
        store.set({ status: 'idle', level: 0 });
      }
    },
  };
}
