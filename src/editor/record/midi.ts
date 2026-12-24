import { createStore, type Store } from '../store/view.ts';
import type { LiveInput } from './live-input.ts';

export type MidiState = {
  status: 'off' | 'asking' | 'on' | 'refused' | 'missing';
  /** the connected keyboards */
  names: readonly string[];
};
export type Midi = {
  store: Pick<Store<MidiState>, 'get' | 'subscribe'>;
  /** asks the person for permission the first time */
  connect: () => Promise<void>;
  disconnect: () => void;
};

export type MidiMessage =
  | { type: 'on'; channel: number; pitch: number; velocity: number }
  | { type: 'off'; channel: number; pitch: number }
  | { type: 'pedal'; channel: number; down: boolean }
  | { type: 'silence'; channel: number };

/** The messages that matter for playing notes; null for all others. */
export function parseMidi(data: ArrayLike<number>): MidiMessage | null {
  const [status = 0, a = 0, b = 0] = Array.from(data);
  const channel = status & 0x0f;
  const kind = status & 0xf0;
  // many keyboards send a note on without velocity instead of a note off
  if (kind === 0x90 && b > 0) return { type: 'on', channel, pitch: a, velocity: b };
  if (kind === 0x90 || kind === 0x80) return { type: 'off', channel, pitch: a };
  if (kind === 0xb0 && a === 64) return { type: 'pedal', channel, down: b >= 64 };
  if (kind === 0xb0 && (a === 120 || a === 123)) return { type: 'silence', channel };
  return null;
}

/** Turns the messages of one keyboard into notes; the pedal holds notes whose keys are up. */
export function createMidiReader(live: LiveInput, device: string) {
  const pedal = new Set<number>();
  const waiting = new Set<string>();
  const prefix = `midi/${device}/`;
  return (data: ArrayLike<number>, at: number) => {
    const m = parseMidi(data);
    if (!m) return;
    const channel = `${prefix}${m.channel}/`;
    if (m.type === 'on') {
      waiting.delete(`${channel}${m.pitch}`);
      live.press(`${channel}${m.pitch}`, m.pitch, m.velocity, at);
    } else if (m.type === 'off') {
      if (pedal.has(m.channel)) waiting.add(`${channel}${m.pitch}`);
      else live.release(`${channel}${m.pitch}`, at);
    } else if (m.type === 'silence') live.releaseAll(channel);
    else if (m.down) pedal.add(m.channel);
    else {
      pedal.delete(m.channel);
      for (const key of [...waiting]) {
        if (!key.startsWith(channel)) continue;
        waiting.delete(key);
        live.release(key, at);
      }
    }
  };
}

export function createMidi(live: LiveInput): Midi {
  const store = createStore<MidiState>({ status: 'off', names: [] });
  let access: MIDIAccess | null = null;
  const readers = new Map<string, ReturnType<typeof createMidiReader>>();

  const attach = () => {
    if (!access) return;
    const inputs = [...access.inputs.values()].filter((i) => i.state === 'connected');
    for (const id of [...readers.keys()]) {
      if (inputs.some((i) => i.id === id)) continue;
      // unplugged with keys down
      readers.delete(id);
      live.releaseAll(`midi/${id}/`);
    }
    for (const input of inputs) {
      if (readers.has(input.id)) continue;
      const read = createMidiReader(live, input.id);
      readers.set(input.id, read);
      input.onmidimessage = (e) => e.data && read(e.data, e.timeStamp);
    }
    store.set({ status: 'on', names: inputs.map((i) => i.name ?? 'MIDI keyboard') });
  };
  const connect = async () => {
    if (!('requestMIDIAccess' in navigator)) return store.set({ status: 'missing' });
    store.set({ status: 'asking' });
    try {
      access = await navigator.requestMIDIAccess();
    } catch {
      return store.set({ status: 'refused' });
    }
    access.onstatechange = attach;
    attach();
  };
  return {
    store,
    connect,
    disconnect: () => {
      if (access) {
        access.onstatechange = null;
        for (const input of access.inputs.values()) input.onmidimessage = null;
      }
      access = null;
      readers.clear();
      live.releaseAll('midi/');
      store.set({ status: 'off', names: [] });
    },
  };
}
