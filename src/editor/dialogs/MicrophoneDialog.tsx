import { useEffect, useState } from 'react';
import { encodeWav } from '../../engine/wav.ts';
import { MAX_SAMPLE_SECONDS } from '../../project/samples.ts';
import { useApp } from '../app.ts';
import { Button, Checkbox, Dialog, TextField } from '../kit/index.tsx';
import { createMicrophone } from '../record/microphone.ts';
import { type Take, trimTake } from '../record/take.ts';
import { useValue } from '../store/view.ts';
import { Waveform } from '../Waveform.tsx';
import { addWavTrack } from '../wav-import.ts';

/** Records a sound with the microphone and puts it on a track of its own. */
export function MicrophoneDialog() {
  const app = useApp();
  const [microphone] = useState(createMicrophone);
  const { status, error, seconds, level } = useValue(microphone.store, (s) => s);
  const [take, setTake] = useState<Take | null>(null);
  const [trim, setTrim] = useState(true);
  const [name, setName] = useState('Recording');
  // whatever closes the dialog also closes the microphone
  useEffect(() => () => microphone.stop(), [microphone]);

  const close = () => {
    app.player.stop();
    app.view.set({ dialog: null });
  };
  const record = async () => {
    // the microphone would hear it
    app.player.stop();
    const made = await microphone.record();
    if (made) setTake(made);
  };
  const sound = take && (trim ? trimTake(take) : take);
  const add = () => {
    if (!sound) return;
    app.player.stop();
    const bytes = encodeWav(sound.left, sound.right, sound.rate);
    app.view.set({ dialog: null });
    addWavTrack(app, { name: `${name.trim() || 'Recording'}.wav`, bytes }, app.view.get().cursor);
  };
  const recording = status === 'recording';
  return (
    <Dialog
      title="Record from microphone"
      width={440}
      onClose={close}
      footer={
        <>
          {sound && status === 'idle' && (
            <Button
              onClick={() => void app.player.playBuffer(sound.left, sound.right, sound.rate, 1)}
            >
              Play
            </Button>
          )}
          <span className="spacer" />
          <Button
            variant={sound ? 'default' : 'primary'}
            disabled={status === 'asking'}
            onClick={() => (recording ? microphone.stop() : void record())}
          >
            {recording ? 'Stop' : sound ? 'Record again' : 'Record'}
          </Button>
          {sound && status === 'idle' && (
            <Button variant="primary" onClick={add}>
              Add as a track
            </Button>
          )}
        </>
      }
    >
      {error && (
        <p className="note-text" data-tone="error" role="alert">
          {error}
        </p>
      )}
      {status === 'asking' && <p className="note-text">Waiting for permission…</p>}
      {recording && (
        <>
          <p className="note-text" role="timer">
            {`${seconds.toFixed(1)} s of at most ${MAX_SAMPLE_SECONDS} s`}
          </p>
          <meter
            className="input-level"
            aria-label="Input level"
            min={0}
            max={1}
            high={0.98}
            value={Math.sqrt(Math.min(1, level))}
          />
        </>
      )}
      {status === 'idle' && !sound && !error && (
        <p className="note-text">
          The song does not play while it records. The microphone is only on until you press Stop.
        </p>
      )}
      {status === 'idle' && sound && (
        <>
          <Waveform data={sound.left} height={64} fill />
          <p className="note-text">{`${(sound.left.length / sound.rate).toFixed(2)} s`}</p>
          <Checkbox label="Cut the silence at both ends" value={trim} onChange={setTrim}>
            Cut the silence at both ends
          </Checkbox>
          <TextField
            aria-label="Name of the recording"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </>
      )}
    </Dialog>
  );
}
