import type { FromEngine, ToEngine } from '../src/engine/live/messages.ts';
import type { Platform, StoredProject } from '../src/platform/types.ts';

/**
 * The whole app without its screen: the real player, audio processor and engine behind a stand-in
 * AudioContext. Time only passes in `run`.
 */
const RATE = 48000;
let now = 1000;
let frames = 0;
export const sound = { outputLatency: 0 };

type Processor = {
  port: { onmessage: (e: { data: ToEngine }) => void };
  process: (inputs: [], outputs: Float32Array[][]) => boolean;
};
type NodePort = { onmessage?: (e: { data: FromEngine }) => void };
let make: (new () => Processor) | null = null;
let processor: Processor | null = null;
let nodePort: NodePort | null = null;

Object.defineProperty(performance, 'now', { value: () => now, configurable: true });
Object.defineProperty(globalThis, 'currentTime', { get: () => frames / RATE });
Object.assign(globalThis, {
  sampleRate: RATE,
  AudioWorkletProcessor: class {
    port = { postMessage: (data: FromEngine) => nodePort?.onmessage?.({ data }) };
  },
  registerProcessor: (_: string, made: new () => Processor) => {
    make = made;
  },
  AudioContext: class {
    state = 'running';
    destination = {};
    audioWorklet = { addModule: async () => {} };
    get currentTime() {
      return frames / RATE;
    }
    get outputLatency() {
      return sound.outputLatency;
    }
    async resume() {}
  },
  AudioWorkletNode: class {
    port = {
      postMessage: (data: ToEngine) => processor?.port.onmessage({ data: structuredClone(data) }),
    };
    constructor() {
      processor = make && new make();
      nodePort = this.port as NodePort;
    }
    connect() {}
  },
});
await import('../src/engine/live/processor.ts');
const { createApp } = await import('../src/editor/app.ts');
export { createApp };

const settle = () => new Promise((r) => setImmediate(r));
export const time = () => now;
export async function run(ms: number): Promise<void> {
  const until = now + ms;
  await settle();
  while (now < until) {
    processor?.process([], [[new Float32Array(128), new Float32Array(128)]]);
    frames += 128;
    now += (128 / RATE) * 1000;
  }
  await settle();
}

/** the app's storage in memory */
export function memory(more: Partial<Platform> = {}) {
  const db = new Map<string, StoredProject>();
  let writes = 0;
  const platform = {
    load: async (id: string) => db.get(id) ?? null,
    loadLast: async () => null,
    list: async () => [],
    sounds: {
      list: async () => [],
      data: async () => ({}),
      put: async () => {},
      remove: async () => {},
    },
    save: async (project, expected) => {
      const other = db.get(project.id);
      if (other && other.stamp !== expected) return { ok: false, other };
      const stamp = String(++writes);
      db.set(project.id, { project, savedAt: 0, stamp });
      return { ok: true, stamp };
    },
    ...more,
  } as Platform;
  return { db, platform };
}
