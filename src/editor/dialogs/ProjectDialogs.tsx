import { useEffect, useState } from 'react';
import type { Template } from '../../commands/templates.ts';
import type { StoredEntry } from '../../platform/types.ts';
import type { Problem } from '../../project/problems.ts';
import type { Project } from '../../project/schema.ts';
import { parseProject } from '../../project/validate.ts';
import { useApp } from '../app.ts';
import { Button, Dialog } from '../kit/index.tsx';
import { useValue } from '../store/view.ts';
import { ProblemList } from './ProblemList.tsx';

const TEMPLATES: { id: Template; title: string; text: string }[] = [
  { id: 'one-shot', title: 'One-shot', text: 'One track and a 500 ms clip, times in ms' },
  { id: 'loop', title: 'Loop', text: 'Three tracks with 2-bar clips, 120 BPM, loop on' },
  { id: 'empty', title: 'Empty', text: 'No tracks' },
];

export function StartDialog({ first }: { first: boolean }) {
  const app = useApp();
  const close = () => app.view.set({ dialog: null });
  return (
    <Dialog title="New project" width={520} {...(first ? {} : { onClose: close })}>
      <div className="templates">
        {TEMPLATES.map((t) => (
          <button key={t.id} type="button" onClick={() => void app.create(t.id)}>
            <b>{t.title}</b>
            <span>{t.text}</span>
          </button>
        ))}
      </div>
      {first && (
        <div className="row">
          <Button variant="link" onClick={() => app.view.set({ dialog: 'open' })}>
            Open a project file…
          </Button>
        </div>
      )}
    </Dialog>
  );
}

const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function OpenDialog({ first }: { first: boolean }) {
  const app = useApp();
  const { platform, view, session } = app;
  const [entries, setEntries] = useState<StoredEntry[] | null>(null);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [pending, setPending] = useState<Project | null>(null);
  useEffect(() => {
    platform.list().then(setEntries, () => setEntries([]));
  }, [platform]);
  const current = session.get().project;
  const fail = (e: unknown) =>
    setProblems([{ code: 'invalid-json', message: e instanceof Error ? e.message : String(e) }]);

  const openFile = async () => {
    setProblems([]);
    const file = await platform.openText('.json,application/json');
    if (!file) return;
    const result = parseProject(file.text);
    if (!result.ok) return setProblems(result.problems);
    const stored = await platform.load(result.value.id);
    const live = !first && current.id === result.value.id ? current : stored?.project;
    // the same project in another state: ask before one replaces the other
    if (live && JSON.stringify(live) !== JSON.stringify(result.value)) setPending(result.value);
    else await app.open(result.value, 'file');
  };
  const openStored = async (id: string) => {
    const stored = await platform.load(id);
    if (!stored) return;
    const result = parseProject(JSON.stringify(stored.project));
    if (result.ok) await app.open(result.value, 'storage');
    else setProblems(result.problems);
  };

  if (pending)
    return (
      <ConflictDialog
        file={pending}
        onCancel={() => setPending(null)}
        onReplace={() => void app.open(pending, 'file')}
      />
    );
  return (
    <Dialog
      title="Open"
      onClose={() => view.set({ dialog: first ? 'start' : null })}
      footer={
        <Button variant="primary" onClick={() => void openFile().catch(fail)}>
          Choose a file…
        </Button>
      }
    >
      {problems.length > 0 && <ProblemList problems={problems} />}
      <ul className="recent" aria-label="Projects in this browser">
        {entries?.map((e) => (
          <li key={e.id}>
            <button type="button" onClick={() => void openStored(e.id).catch(fail)}>
              <b>{e.name}</b>
              <span>{e.id === current.id && !first ? 'open now' : when.format(e.savedAt)}</span>
            </button>
          </li>
        ))}
        {entries?.length === 0 && <li className="note-text">No projects in this browser yet.</li>}
      </ul>
    </Dialog>
  );
}

function ConflictDialog(p: { file: Project; onCancel: () => void; onReplace: () => void }) {
  const app = useApp();
  const { platform, session } = app;
  const [now] = useState(() => session.get().project);
  const [mine, setMine] = useState<Project | null>(now.id === p.file.id ? now : null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (now.id !== p.file.id)
      void platform.load(p.file.id).then((s) => setMine(s?.project ?? null));
  }, [platform, now.id, p.file.id]);
  const open = now.id === p.file.id;
  return (
    <Dialog
      title="The file differs from this browser"
      onClose={p.onCancel}
      footer={
        <>
          <Button onClick={p.onCancel}>Keep this browser’s</Button>
          {open && (
            <Button onClick={() => void app.saveJson().then(() => setSaved(true))}>
              {saved ? 'Saved' : 'Save this browser’s as JSON'}
            </Button>
          )}
          <Button variant="primary" onClick={p.onReplace}>
            Open the file
          </Button>
        </>
      }
    >
      <p>
        “{p.file.name}” is also kept in this browser. Opening the file replaces that copy, and its
        undo history is lost.
      </p>
      <dl className="facts">
        <dt>This browser</dt>
        <dd>{mine ? `revision ${mine.revision}` : '…'}</dd>
        <dt>The file</dt>
        <dd>revision {p.file.revision}</dd>
      </dl>
    </Dialog>
  );
}

/** Another tab wrote the same project since this one read it. */
export function StorageConflict() {
  const app = useApp();
  const { status, other } = useValue(app.autosave, (s) => s);
  if (status !== 'conflict' || !other) return null;
  return (
    <Dialog
      title="This project was changed in another tab"
      footer={
        <>
          <Button onClick={() => void app.saveJson()}>Save this tab’s as JSON</Button>
          <Button onClick={() => void app.open(other.project, 'storage')}>Use the other</Button>
          <Button variant="primary" onClick={app.autosave.overwrite}>
            Keep this tab’s
          </Button>
        </>
      }
    >
      <p>Saving has stopped so that neither state is lost. Choose which one to keep.</p>
      <dl className="facts">
        <dt>This tab</dt>
        <dd>revision {app.session.get().project.revision}</dd>
        <dt>The other</dt>
        <dd>
          revision {other.project.revision}, {when.format(other.savedAt)}
        </dd>
      </dl>
    </Dialog>
  );
}
