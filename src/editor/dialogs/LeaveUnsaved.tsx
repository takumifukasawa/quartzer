import { useState } from 'react';
import { useApp } from '../app.ts';
import { Button, Dialog } from '../kit/index.tsx';
import { useValue } from '../store/view.ts';

/** Another project is to be opened, and the app could not store the changes of this one. */
export function LeaveUnsaved() {
  const app = useApp();
  const answer = useValue(app.leaving, (s) => s.answer);
  return answer && <Question answer={answer} />;
}

function Question({ answer }: { answer: (leave: boolean) => void }) {
  const app = useApp();
  const error = useValue(app.autosave, (s) => s.error);
  const [problem, setProblem] = useState<string | null>(null);
  const save = () =>
    app.saveAs().catch((e: unknown) => setProblem(e instanceof Error ? e.message : String(e)));
  return (
    <Dialog
      title="This project could not be saved"
      onClose={() => answer(false)}
      footer={
        <>
          <Button onClick={() => void save()}>Save as a file…</Button>
          <Button onClick={() => answer(true)}>Leave without saving</Button>
          <Button variant="primary" onClick={() => answer(false)}>
            Stay
          </Button>
        </>
      }
    >
      <p>Its last changes are only on this page. Leaving it now loses them and the undo history.</p>
      {(problem ?? error) && (
        <p className="note-text" data-tone="error" role="alert">
          {problem ?? error}
        </p>
      )}
    </Dialog>
  );
}
