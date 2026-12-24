import { useMemo, useState } from 'react';
import { applyBatch } from '../../commands/batch.ts';
import { type Change, diffProjects } from '../../commands/diff.ts';
import type { Problem } from '../../project/problems.ts';
import { useApp } from '../app.ts';
import { Button, Dialog } from '../kit/index.tsx';
import { useValue } from '../store/view.ts';
import { ProblemList } from './ProblemList.tsx';

const short = (v: unknown): string => {
  if (typeof v === 'number') return String(Number(v.toFixed(4)));
  const text = typeof v === 'string' ? v : JSON.stringify(v);
  return text === undefined ? '—' : text.length > 60 ? `${text.slice(0, 57)}…` : text;
};

function Row({ change: c }: { change: Change }) {
  return (
    <tr data-kind={c.kind}>
      <td title={c.id}>{c.name ?? c.id ?? c.entity}</td>
      <td>{[c.entity, c.path].filter(Boolean).join(' · ')}</td>
      <td>{c.kind === 'added' ? 'added' : short(c.before)}</td>
      <td>{c.kind === 'removed' ? 'removed' : short(c.after)}</td>
    </tr>
  );
}

/** An edit file from an agent: checked, shown as changes, then applied as one undo step. */
export function EditsDialog() {
  const { session, view, platform } = useApp();
  const project = useValue(session, (s) => s.project);
  const [text, setText] = useState('');
  const [failed, setFailed] = useState<Problem[]>([]);
  const close = () => {
    session.dropPreview();
    view.set({ dialog: null });
  };
  const result = useMemo(() => {
    if (!text.trim()) return null;
    try {
      const batch: unknown = JSON.parse(text);
      return { batch, applied: applyBatch(project, batch) };
    } catch (e) {
      const problems: Problem[] = [{ code: 'invalid-json', message: String(e) }];
      return { batch: null, applied: { ok: false as const, problems } };
    }
  }, [text, project]);
  const changes = result?.applied.ok ? diffProjects(project, result.applied.value.project) : [];
  const problems = result && !result.applied.ok ? result.applied.problems : failed;
  const stale = problems.some((p) => p.code === 'stale-revision');
  const load = async () => {
    const file = await platform.openText('.json,application/json');
    if (file) setText(file.text);
  };
  return (
    <Dialog
      title="Apply edit file"
      width={720}
      onClose={close}
      footer={
        <>
          <span className="note-text">
            {result?.applied.ok
              ? `Revision ${project.revision} → ${result.applied.value.project.revision}`
              : `This project is at revision ${project.revision}`}
          </span>
          <span className="spacer" />
          <Button onClick={() => void load()}>Choose a file…</Button>
          <Button
            variant="primary"
            disabled={!result?.applied.ok}
            onClick={() => {
              const done = session.applyFile(result?.batch);
              if (done.ok) close();
              else setFailed(done.problems);
            }}
          >
            Apply
          </Button>
        </>
      }
    >
      <textarea
        aria-label="Edits as JSON"
        spellCheck={false}
        placeholder={`{ "expectedRevision": ${project.revision}, "commands": [ … ] }`}
        value={text}
        onChange={(e) => {
          setFailed([]);
          setText(e.target.value);
        }}
      />
      {problems.length > 0 && <ProblemList problems={problems} />}
      {stale && (
        <p className="note-text">
          Nothing was changed. Save the project as JSON again and have the edits written for it.
        </p>
      )}
      {result?.applied.ok && (
        <div className="changes">
          <table>
            <thead>
              <tr>
                <th>What</th>
                <th>Where</th>
                <th>Now</th>
                <th>After</th>
              </tr>
            </thead>
            <tbody>
              {changes.slice(0, 200).map((c, i) => (
                <Row key={i} change={c} />
              ))}
            </tbody>
          </table>
          {changes.length === 0 && <p className="note-text">The edits change nothing.</p>}
          {changes.length > 200 && (
            <p className="note-text">and {changes.length - 200} more changes</p>
          )}
        </div>
      )}
    </Dialog>
  );
}
