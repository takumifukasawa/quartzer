import { useSyncExternalStore } from 'react';

export type BottomTab = 'notes' | 'devices' | 'automation' | 'mixer';
export type ViewState = {
  trackId: string | null;
  clipId: string | null;
  noteIds: readonly string[];
  tab: BottomTab;
  /** one click in the piano roll adds a note */
  draw: boolean;
  /** ticks on the beats while the project plays */
  click: boolean;
  countIn: boolean;
  /** the letter keys play notes */
  keys: boolean;
  /** how close to the grid Quantize moves, 0..1 */
  quantize: number;
  /** how times are written and gridded; the project does not change */
  time: 'bars' | 'seconds';
  /** grid in ticks (bars) or seconds; 0 is off */
  snapTicks: number;
  snapSeconds: number;
  /** arrangement zoom, px per second at any tempo */
  zoom: number;
  /** where playback starts, ticks */
  cursor: number;
  dialog: 'start' | 'open' | 'export' | 'edits' | 'midi' | 'sounds' | 'microphone' | null;
  /** something that was done, but not quite as asked */
  notice: string | null;
};

export type Store<T> = {
  get: () => T;
  set: (next: Partial<T>) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createStore<T extends object>(initial: T): Store<T> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set: (next) => {
      state = { ...state, ...next };
      for (const l of [...listeners]) l();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const INITIAL_VIEW: ViewState = {
  trackId: null,
  clipId: null,
  noteIds: [],
  tab: 'devices',
  draw: false,
  click: false,
  countIn: true,
  keys: false,
  quantize: 1,
  time: 'bars',
  snapTicks: 240,
  snapSeconds: 0.01,
  zoom: 60,
  cursor: 0,
  dialog: null,
  notice: null,
};

type Readable<T> = { get: () => T; subscribe: (listener: () => void) => () => void };
/** One value out of a store; the component renders again only when that value changes. */
export const useValue = <T, V>(store: Readable<T>, pick: (state: T) => V): V =>
  useSyncExternalStore(store.subscribe, () => pick(store.get()));
