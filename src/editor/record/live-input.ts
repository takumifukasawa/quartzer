import type { Player } from '../../engine/live/player.ts';
import type { Store, ViewState } from '../store/view.ts';
import type { Recorder } from './recorder.ts';

/** Notes from a keyboard of any kind: heard on the selected track, and recorded. */
export type LiveInput = {
  /** `source` names the key, so that its release finds the note whatever is selected by then */
  press: (source: string, pitch: number, velocity: number, at: number) => void;
  release: (source: string, at: number) => void;
  /** lets go of every key whose source starts with this */
  releaseAll: (source: string) => void;
};

export function createLiveInput(
  view: Store<ViewState>,
  player: Player,
  recorder: Recorder,
): LiveInput {
  const held = new Map<string, { trackId: string; pitch: number }>();
  const release = (source: string, at: number) => {
    const note = held.get(source);
    if (!note) return;
    held.delete(source);
    void player.noteOff(note.trackId, note.pitch);
    recorder.noteOff(note.trackId, note.pitch, at);
  };
  return {
    press: (source, pitch, velocity, at) => {
      const { trackId } = view.get();
      release(source, at);
      if (!trackId || pitch < 0 || pitch > 127) return;
      held.set(source, { trackId, pitch });
      void player.noteOn(trackId, pitch, velocity);
      recorder.noteOn(trackId, pitch, velocity, at);
    },
    release,
    releaseAll: (source) => {
      for (const key of [...held.keys()])
        if (key.startsWith(source)) release(key, performance.now());
    },
  };
}
