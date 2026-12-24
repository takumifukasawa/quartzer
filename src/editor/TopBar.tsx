import { useEffect, useRef, useState } from 'react';
import { MASTER_GAIN, TEMPO_BPM } from '../project/params.ts';
import { formatBarBeat, formatSeconds, secondsToTicks } from '../project/time.ts';
import { useApp, useProject, useView } from './app.ts';
import {
  Button,
  IconButton,
  Icons,
  Menu,
  ParamField,
  TextField,
  TimeSwitch,
  Toggle,
} from './kit/index.tsx';
import { saveMidi } from './export.ts';
import { FileStatus } from './FileStatus.tsx';
import { Meter } from './Meters.tsx';
import { PlayAlong, RecordButton } from './record/RecordControls.tsx';
import { useValue } from './store/view.ts';
import { importWav } from './wav-import.ts';

function ProjectName() {
  const { session } = useApp();
  const { name } = useProject();
  const [text, setText] = useState(name);
  const [shown, setShown] = useState(name);
  if (shown !== name) {
    setShown(name);
    setText(name);
  }
  const commit = () => {
    const next = text.trim().slice(0, 80);
    if (!next) setText(name);
    else if (next !== name) session.run('Rename project', [{ op: 'project.update', name: next }]);
  };
  return (
    <TextField
      className="project-name"
      aria-label="Project name"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') setText(name);
      }}
    />
  );
}

function SaveStatus() {
  const { autosave, session, file } = useApp();
  const { status, error, fileRevision } = useValue(autosave, (s) => s);
  const revision = useValue(session, (s) => s.project.revision);
  if (file && status !== 'failed') return <FileStatus link={file} />;
  const text = {
    saved: 'Saved in browser',
    saving: 'Saving…',
    conflict: 'Not saved: open elsewhere',
    failed: 'Not saved',
  }[status];
  const json = fileRevision === revision ? 'JSON is current' : 'Changes are not in a JSON file';
  return (
    <span
      className="save-status"
      data-status={status}
      data-testid="save-status"
      title={error ?? `${json}. Revision ${revision}`}
    >
      {text}
      {status === 'saved' && fileRevision !== revision && <i aria-label={json} />}
    </span>
  );
}

function Position() {
  const app = useApp();
  const time = useView((v) => v.time);
  const main = useRef<HTMLSpanElement>(null);
  const other = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      const s = app.position();
      const bars = formatBarBeat(secondsToTicks(s, app.session.current().tempo.bpm) + 0.01);
      const seconds = formatSeconds(s);
      const [a, b] = time === 'bars' ? [bars, seconds] : [seconds, bars];
      if (main.current && main.current.textContent !== a) main.current.textContent = a;
      if (other.current && other.current.textContent !== b) other.current.textContent = b;
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [app, time]);
  return (
    <div className="position" data-testid="position" aria-label="Position">
      <span ref={main} />
      <span ref={other} />
    </div>
  );
}

export function TopBar() {
  const app = useApp();
  const { session, player, view } = app;
  const project = useProject();
  const { playing, audio, error } = useValue(player, (s) => s);
  const undo = useValue(session, (s) => s.undo.at(-1)?.label);
  const redo = useValue(session, (s) => s.redo.at(-1)?.label);
  return (
    <header className="topbar">
      <div className="group">
        <Menu
          label="Project menu"
          variant="ghost"
          items={[
            { id: 'start', label: 'New…' },
            { id: 'open', label: 'Open…' },
            ...(app.file
              ? [
                  { id: 'save', label: 'Save', hint: '⌘S' },
                  { id: 'save-as', label: 'Save as…', hint: '⇧⌘S' },
                ]
              : [{ id: 'save', label: 'Save as JSON', hint: '⌘S' }]),
            { id: 'edits', label: 'Apply edit file…' },
            { id: 'midi', label: 'Import MIDI file…' },
            { id: 'wav', label: 'Import WAV file…' },
            { id: 'microphone', label: 'Record from microphone…' },
            { id: 'save-midi', label: 'Export as MIDI file', disabled: !project.clips.length },
          ]}
          onSelect={(id) => {
            if (id === 'save') void app.save();
            else if (id === 'save-as') void app.saveAs();
            else if (id === 'wav') void importWav(app);
            else if (id === 'save-midi') void saveMidi(app);
            else view.set({ dialog: id as 'start' | 'open' | 'edits' | 'midi' | 'microphone' });
          }}
        >
          Quartzer
        </Menu>
        <ProjectName />
        <SaveStatus />
      </div>
      <div className="group">
        <IconButton
          label={undo ? `Undo ${undo} (⌘Z)` : 'Nothing to undo'}
          variant="ghost"
          disabled={!undo}
          onClick={app.undo}
          data-testid="undo"
        >
          {Icons.undo}
        </IconButton>
        <IconButton
          label={redo ? `Redo ${redo} (⇧⌘Z)` : 'Nothing to redo'}
          variant="ghost"
          disabled={!redo}
          onClick={app.redo}
          data-testid="redo"
        >
          {Icons.redo}
        </IconButton>
      </div>
      <div className="group transport">
        <div className="field-tempo">
          <ParamField
            def={TEMPO_BPM}
            value={project.tempo.bpm}
            edit={(bpm) => [{ op: 'tempo.set', bpm }]}
            testId="tempo"
          />
        </div>
        <Position />
        <div className="transport-keys">
          <Button
            className="play"
            data-testid="play"
            aria-label="Play"
            aria-pressed={playing}
            tip="Play from the start mark (Space)"
            onClick={() => {
              if (playing) app.togglePlay();
              app.togglePlay();
            }}
          >
            {Icons.play}
          </Button>
          <Button
            className="stop"
            data-testid="stop"
            aria-label="Stop"
            tip="Stop (Space). Again: back to the beginning"
            onClick={() => (playing ? app.togglePlay() : app.seek(0))}
          >
            {Icons.stop}
          </Button>
          <RecordButton />
          <Toggle
            label="Loop"
            value={project.loop.enabled}
            onChange={(enabled) => session.run('Loop', [{ op: 'loop.set', enabled }])}
          >
            {Icons.loop}
          </Toggle>
          <PlayAlong />
        </div>
        <TimeSwitch />
        {audio === 'failed' && (
          <span className="audio-error" role="alert" title={error ?? ''}>
            No sound: {error}
          </span>
        )}
      </div>
      <div className="group end">
        <Meter />
        <div className="field-master">
          <ParamField
            def={MASTER_GAIN}
            value={project.master.gain}
            edit={(gain) => [{ op: 'master.set', gain }]}
          />
        </div>
        <Button
          variant="primary"
          disabled={!project.clips.length}
          tip={project.clips.length ? 'Export WAV files' : 'Add a clip first'}
          onClick={() => view.set({ dialog: 'export' })}
        >
          Export
        </Button>
      </div>
    </header>
  );
}
