import { useEffect, useState } from 'react';
import type { Template } from '../../commands/templates.ts';
import type { DiskFile, ProjectFiles, StoredEntry } from '../../platform/types.ts';
import type { Problem } from '../../project/problems.ts';
import type { Project } from '../../project/schema.ts';
import { parseProject } from '../../project/validate.ts';
import { useApp } from '../app.ts';
import { Button, Dialog } from '../kit/index.tsx';
import { sameProject } from '../store/file-link.ts';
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
  const [pending, setPending] = useState<{ project: Project; disk?: DiskFile } | null>(null);
  const place = app.file ? 'on this computer' : 'in this browser';
  useEffect(() => {
    platform.list().then(setEntries, () => setEntries([]));
  }, [platform]);
  const current = session.get().project;
  const fail = (e: unknown) =>
    setProblems([{ code: 'invalid-json', message: e instanceof Error ? e.message : String(e) }]);

  const openFile = async () => {
    setProblems([]);
    const disk = platform.files && (await platform.files.choose());
    const file = platform.files ? disk : await platform.openText('.json,application/json');
    if (!file) return;
    const from = disk ? { disk } : {};
    const result = parseProject(file.text);
    if (!result.ok) return setProblems(result.problems);
    const stored = await platform.load(result.value.id);
    // a copy from an earlier Quartzer is compared as it would open
    const kept = stored && parseProject(JSON.stringify(stored.project));
    const live =
      !first && current.id === result.value.id ? current : kept?.ok ? kept.value : stored?.project;
    if (live && (await isInItsFile(live, platform.files)))
      return app.open(result.value, 'file', disk ?? undefined);
    // the same project in another state: ask before one replaces the other
    if (live && !sameProject(live, result.value)) setPending({ project: result.value, ...from });
    else await app.open(result.value, 'file', disk ?? undefined);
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
        file={pending.project}
        onCancel={() => setPending(null)}
        onReplace={() => void app.open(pending.project, 'file', pending.disk)}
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
      <ul className="recent" aria-label={`Projects ${place}`}>
        {entries?.map((e) => (
          <li key={e.id}>
            <button type="button" onClick={() => void openStored(e.id).catch(fail)}>
              <b>{e.name}</b>
              <span>{e.id === current.id && !first ? 'open now' : when.format(e.savedAt)}</span>
            </button>
          </li>
        ))}
        {entries?.length === 0 && <li className="note-text">No projects {place} yet.</li>}
      </ul>
    </Dialog>
  );
}

/** The copy kept by the app has nothing that its own file lacks, so another file may replace it. */
async function isInItsFile(kept: Project, files: ProjectFiles | undefined): Promise<boolean> {
  const own = await files?.recall(kept.id);
  const parsed = own && parseProject(own.text);
  return Boolean(parsed?.ok && sameProject(parsed.value, kept));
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
  const here = app.file ? 'your unsaved copy' : 'this browser';
  return (
    <Dialog
      title={`The file differs from ${here}`}
      onClose={p.onCancel}
      footer={
        <>
          <Button onClick={p.onCancel}>
            {app.file ? 'Keep the unsaved copy' : 'Keep this browser’s'}
          </Button>
          {open && (
            <Button onClick={() => void app.saveAs().then(() => setSaved(true))}>
              {saved ? 'Saved' : app.file ? 'Save it as…' : 'Save this browser’s as JSON'}
            </Button>
          )}
          <Button variant="primary" onClick={p.onReplace}>
            Open the file
          </Button>
        </>
      }
    >
      <p>
        “{p.file.name}” is also kept {app.file ? 'on this computer' : 'in this browser'}. Opening
        the file replaces that copy, and its undo history is lost.
      </p>
      <dl className="facts">
        <dt>{app.file ? 'Unsaved copy' : 'This browser'}</dt>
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
          <Button onClick={() => void app.saveAs()}>Save this tab’s as JSON</Button>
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
