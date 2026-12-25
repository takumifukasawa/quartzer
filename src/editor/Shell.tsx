import { useEffect } from 'react';
import { useApp, useProject, useView } from './app.ts';
import { Arrange } from './arrange/Arrange.tsx';
import { AutomationPanel } from './bottom/AutomationPanel.tsx';
import { DevicePanel } from './bottom/DevicePanel.tsx';
import { Mixer } from './bottom/Mixer.tsx';
import { PianoRoll } from './bottom/PianoRoll.tsx';
import { EditsDialog } from './dialogs/EditsDialog.tsx';
import { ExportDialog } from './dialogs/ExportDialog.tsx';
import { LeaveUnsaved } from './dialogs/LeaveUnsaved.tsx';
import { MicrophoneDialog } from './dialogs/MicrophoneDialog.tsx';
import { MidiDialog } from './dialogs/MidiDialog.tsx';
import { ProblemList } from './dialogs/ProblemList.tsx';
import { FileConflict } from './dialogs/FileConflict.tsx';
import { OpenDialog, StartDialog, StorageConflict } from './dialogs/ProjectDialogs.tsx';
import { SoundsDialog } from './dialogs/SoundsDialog.tsx';
import { IconButton, Icons, Segmented } from './kit/index.tsx';
import { MeterProvider } from './Meters.tsx';
import { useShortcuts } from './shortcuts.ts';
import { SidePanel } from './side/SidePanel.tsx';
import { type BottomTab, useValue } from './store/view.ts';
import { useWavDrop } from './wav-import.ts';
import { TopBar } from './TopBar.tsx';

function Bottom() {
  const { view } = useApp();
  const project = useProject();
  const tab = useView((v) => v.tab);
  const trackId = useView((v) => v.trackId);
  const clipId = useView((v) => v.clipId);
  const clip = project.clips.find((c) => c.id === clipId);
  const track = project.tracks.find((t) => t.id === trackId);
  return (
    <section className="bottom" aria-label="Editor">
      <div className="bottom-tabs">
        <Segmented
          aria-label="Editor"
          items={[
            { id: 'notes', label: 'Piano roll' },
            { id: 'devices', label: 'Devices' },
            { id: 'automation', label: 'Automation' },
            { id: 'mixer', label: 'Mixer' },
          ]}
          value={tab}
          onChange={(id) => view.set({ tab: id as BottomTab })}
        />
        {tab !== 'mixer' && track && (
          <span className="bottom-target" data-color={track.color}>
            {track.name}
            {tab === 'notes' && clip ? ` / ${clip.name}` : ''}
          </span>
        )}
      </div>
      {tab === 'notes' &&
        (clip ? (
          <PianoRoll key={clip.id} clip={clip} />
        ) : (
          <p className="empty">Select a clip to edit its notes.</p>
        ))}
      {tab === 'devices' &&
        (track ? (
          <DevicePanel trackId={track.id} />
        ) : (
          <p className="empty">Select a track to see its devices.</p>
        ))}
      {tab === 'automation' &&
        (track ? (
          <AutomationPanel key={track.id} trackId={track.id} />
        ) : (
          <p className="empty">Select a track to automate it.</p>
        ))}
      {tab === 'mixer' && <Mixer />}
    </section>
  );
}

function Refused() {
  const { session } = useApp();
  const problems = useValue(session, (s) => s.problems);
  useEffect(() => {
    if (!problems.length) return;
    const timer = setTimeout(session.clearProblems, 8000);
    return () => clearTimeout(timer);
  }, [problems, session]);
  if (!problems.length) return null;
  return (
    <div className="toast">
      <b>Not changed</b>
      <ProblemList problems={problems} />
      <IconButton label="Dismiss" variant="ghost" onClick={session.clearProblems}>
        {Icons.close}
      </IconButton>
    </div>
  );
}

/** What was done differently than asked. */
function Notice() {
  const { view } = useApp();
  const notice = useView((v) => v.notice);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => view.set({ notice: null }), 8000);
    return () => clearTimeout(timer);
  }, [notice, view]);
  if (!notice) return null;
  return (
    <div className="toast" role="status">
      <p>{notice}</p>
      <IconButton label="Dismiss" variant="ghost" onClick={() => view.set({ notice: null })}>
        {Icons.close}
      </IconButton>
    </div>
  );
}

/** `first`: nothing was ever opened here, so a project has to be made or opened before editing */
export function Shell({ first }: { first: boolean }) {
  const app = useApp();
  const dialog = useView((v) => v.dialog);
  const project = useProject();
  useShortcuts();
  useWavDrop();
  useEffect(() => {
    document.title = `${project.name} – Quartzer`;
  }, [project.name]);
  useEffect(() => {
    // the desktop window asks before it closes (desktop.ts)
    if (app.file) return;
    // the last change may still wait for its save
    const leave = (e: BeforeUnloadEvent) => {
      app.recorder.finish();
      if (app.autosave.get().status === 'saved') return;
      void app.autosave.flush();
      e.preventDefault();
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [app]);
  const opened = project.id !== 'none';
  const needsProject = first && !opened;
  return (
    <MeterProvider>
      <div className="shell">
        <TopBar />
        <main>
          <Arrange />
          <SidePanel />
        </main>
        <Bottom />
      </div>
      <Refused />
      <Notice />
      <StorageConflict />
      <LeaveUnsaved />
      {app.file && <FileConflict link={app.file} />}
      {dialog === 'start' && <StartDialog first={needsProject} />}
      {dialog === 'open' && <OpenDialog first={needsProject} />}
      {dialog === 'export' && <ExportDialog />}
      {dialog === 'edits' && <EditsDialog />}
      {dialog === 'midi' && <MidiDialog />}
      {dialog === 'sounds' && <SoundsDialog />}
      {dialog === 'microphone' && <MicrophoneDialog />}
    </MeterProvider>
  );
}
