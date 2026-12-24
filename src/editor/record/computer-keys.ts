import { useEffect } from 'react';
import { useApp, useView } from '../app.ts';
import { shortcutsBlocked } from '../shortcuts.ts';

/** Places on the keyboard, whatever is printed there: two rows like the keys of a piano. */
const SEMITONES: Readonly<Record<string, number>> = Object.fromEntries(
  'KeyA KeyW KeyS KeyE KeyD KeyF KeyT KeyG KeyY KeyH KeyU KeyJ KeyK KeyO KeyL KeyP Semicolon'
    .split(' ')
    .map((code, i) => [code, i]),
);
const OCTAVES: Readonly<Record<string, number>> = { KeyZ: -1, KeyX: 1 };
const VELOCITY = 100;
const SOURCE = 'keys/';

/** While the switch is on, the letter keys play the selected track: A is C, Z and X shift octaves. */
export function useComputerKeys(): void {
  const { live, view, session } = useApp();
  const on = useView((v) => v.keys);
  useEffect(() => {
    if (!on) return;
    let octave = 0;
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || shortcutsBlocked(e)) return;
      const semitone = SEMITONES[e.code];
      const shift = OCTAVES[e.code];
      if (semitone === undefined && shift === undefined) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (shift !== undefined) {
        octave = Math.min(4, Math.max(-4, octave + shift));
        return;
      }
      const { trackId } = view.get();
      const drums = session
        .current()
        .devices.some((d) => d.trackId === trackId && d.type === 'drums');
      // a kit begins with the kick at C2
      const pitch = (drums ? 36 : 60) + 12 * octave + (semitone as number);
      live.press(SOURCE + e.code, pitch, VELOCITY, e.timeStamp);
    };
    const up = (e: KeyboardEvent) => {
      // macOS reports no release of a letter while Cmd is down
      if (e.key === 'Meta') live.releaseAll(SOURCE);
      else live.release(SOURCE + e.code, e.timeStamp);
    };
    // the release of a key is not seen by a window that lost the focus
    const blur = () => live.releaseAll(SOURCE);
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', blur);
      blur();
    };
  }, [on, live, view, session]);
}
