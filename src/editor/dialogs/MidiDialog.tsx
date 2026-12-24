import { useState } from 'react';
import { importCommands, type MidiImport, readMidi } from '../../commands/midi-file.ts';
import { SmfError } from '../../commands/smf.ts';
import { useApp } from '../app.ts';
import { Button, Checkbox, Dialog } from '../kit/index.tsx';

/** Adds the tracks of a MIDI file, after showing what they are and what gets lost. */
export function MidiDialog() {
  const { session, view, platform } = useApp();
  const [file, setFile] = useState<{ name: string; midi: MidiImport } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { project } = session.get();
  // notes that are there already were written for the present tempo
  const [useTempo, setUseTempo] = useState(
    () => !project.clips.some((c) => c.notes.length) && !project.generators.length,
  );
  const close = () => view.set({ dialog: null });
  const choose = async () => {
    setError(null);
    const chosen = await platform.openBytes('.mid,.midi,audio/midi');
    if (!chosen) return;
    setFile(null);
    try {
      const midi = readMidi(chosen.bytes, () => crypto.randomUUID());
      if (midi.parts.length) setFile({ name: chosen.name, midi });
      else setError('There are no notes in this file');
    } catch (e) {
      if (!(e instanceof SmfError)) throw e;
      setError(e.message);
    }
  };
  const add = ({ midi }: { midi: MidiImport }) => {
    const before = new Set(project.tracks.map((t) => t.id));
    if (!session.run('Import MIDI file', importCommands(midi, useTempo)))
      return setError('The tracks could not be added');
    const now = session.current();
    const track = now.tracks.find((t) => !before.has(t.id));
    const clip = now.clips.find((c) => c.trackId === track?.id);
    view.set({
      dialog: null,
      trackId: track?.id ?? null,
      clipId: clip?.id ?? null,
      noteIds: [],
      tab: 'notes',
    });
  };
  return (
    <Dialog
      title="Import MIDI file"
      width={520}
      onClose={close}
      footer={
        <>
          <span className="note-text">{file?.name}</span>
          <span className="spacer" />
          <Button variant={file ? 'default' : 'primary'} onClick={() => void choose()}>
            Choose a file…
          </Button>
          {file && (
            <Button variant="primary" onClick={() => add(file)}>
              {`Add ${file.midi.parts.length} ${file.midi.parts.length === 1 ? 'track' : 'tracks'}`}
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
      {file ? (
        <>
          <dl className="facts" aria-label="Tracks in the file">
            {file.midi.parts.map((p, i) => [
              <dt key={`name-${i}`}>{p.name}</dt>,
              <dd key={`notes-${i}`}>
                {p.notes} {p.notes === 1 ? 'note' : 'notes'}
                {p.drums ? ', drums' : ''}
              </dd>,
            ])}
          </dl>
          {file.midi.bpm !== null && file.midi.bpm !== project.tempo.bpm && (
            <Checkbox label="Use its tempo" value={useTempo} onChange={setUseTempo}>
              {`Use its tempo, ${file.midi.bpm} BPM (now ${project.tempo.bpm})`}
            </Checkbox>
          )}
          {file.midi.warnings.map((w) => (
            <p key={w} className="note-text">
              {w}
            </p>
          ))}
        </>
      ) : (
        <p className="note-text">
          Its tracks are added to this project. Channel 10 becomes drums, the others get a synth
          with a sound close to their instrument.
        </p>
      )}
    </Dialog>
  );
}
