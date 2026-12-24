import { useApp, useView } from '../app.ts';
import { Button, Icons, Toggle } from '../kit/index.tsx';
import { useValue } from '../store/view.ts';
import { useComputerKeys } from './computer-keys.ts';

export function RecordButton() {
  const app = useApp();
  const recording = useValue(app.recorder.store, (s) => s.recording);
  const trackId = useView((v) => v.trackId);
  return (
    <Button
      className="record"
      data-testid="record"
      aria-label="Record"
      aria-pressed={recording}
      disabled={!trackId}
      tip={
        trackId
          ? 'Record what you play on the selected track (R)'
          : 'Select a track to record on first'
      }
      onClick={app.toggleRecord}
    >
      {Icons.record}
    </Button>
  );
}

/** What helps to play along, and what plays. */
export function PlayAlong() {
  const { view, midi } = useApp();
  useComputerKeys();
  const click = useView((v) => v.click);
  const countIn = useView((v) => v.countIn);
  const keys = useView((v) => v.keys);
  const { status, names } = useValue(midi.store, (s) => s);
  const midiLabel = {
    off: 'Connect MIDI keyboards',
    asking: 'Waiting for permission to use MIDI',
    on: names.length ? `MIDI: ${names.join(', ')}` : 'MIDI is on. No keyboard is plugged in',
    refused: 'MIDI was refused. Allow it in the settings of the browser, then press again',
    missing: 'This browser has no MIDI. Use Chrome, Edge or Firefox',
  }[status];
  return (
    <>
      <Toggle label="Metronome" value={click} onChange={(v) => view.set({ click: v })}>
        {Icons.metronome}
      </Toggle>
      <Toggle
        label="Count in one bar before recording"
        value={countIn}
        onChange={(v) => view.set({ countIn: v })}
      >
        {Icons.countIn}
      </Toggle>
      <Toggle
        label="Play notes with the letter keys (M). A is C, Z and X shift octaves"
        value={keys}
        onChange={(v) => view.set({ keys: v })}
      >
        {Icons.keys}
      </Toggle>
      <Toggle
        label={midiLabel}
        value={status === 'on'}
        onChange={(on) => (on ? void midi.connect() : midi.disconnect())}
      >
        {Icons.midi}
      </Toggle>
    </>
  );
}
