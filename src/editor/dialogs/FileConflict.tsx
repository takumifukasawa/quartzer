import { useApp } from '../app.ts';
import { Button, Dialog } from '../kit/index.tsx';
import type { FileLink } from '../store/file-link.ts';
import { useValue } from '../store/view.ts';
import { ProblemList } from './ProblemList.tsx';

/** Another program wrote the file while the project had changes of its own. */
export function FileConflict({ link }: { link: FileLink }) {
  const app = useApp();
  const conflict = useValue(link, (s) => s.conflict);
  const mine = useValue(app.session, (s) => s.project.revision);
  if (!conflict) return null;
  const { project, problems } = conflict;
  return (
    <Dialog
      title={project ? 'The file was changed by another program' : 'The file holds no project'}
      onClose={link.cancel}
      footer={
        <>
          <Button onClick={() => void app.saveAs()}>Save yours as…</Button>
          <Button onClick={link.keepMine}>Keep yours</Button>
          {project && (
            <Button variant="primary" onClick={link.useFile}>
              Use the file
            </Button>
          )}
        </>
      }
    >
      {project ? (
        <>
          <p>
            Yours has changes that the file lacks. “Use the file” can be undone. “Keep yours”
            changes nothing now; the next save replaces the file.
          </p>
          <dl className="facts">
            <dt>Yours</dt>
            <dd>revision {mine}</dd>
            <dt>The file</dt>
            <dd>revision {project.revision}</dd>
          </dl>
        </>
      ) : (
        <>
          <p>Another program changed it. After “Keep yours”, the next save replaces it.</p>
          <ProblemList problems={problems} />
        </>
      )}
    </Dialog>
  );
}
