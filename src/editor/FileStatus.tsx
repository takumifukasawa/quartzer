import type { FileLink } from './store/file-link.ts';
import { useValue } from './store/view.ts';

const TROUBLE = { missing: 'File is missing', unreadable: 'File cannot be read' };

/** The project's file, and whether the project has changes it lacks. */
export function FileStatus({ link }: { link: FileLink }) {
  const { path, edited, trouble, error } = useValue(link, (s) => s);
  const problem = error ? 'Not saved' : trouble && TROUBLE[trouble];
  const name = path?.split(/[\\/]/).at(-1);
  const hint = error ?? (path ? `${path}${edited ? '. Edited' : ''}` : 'Save with ⌘S');
  return (
    <span
      className="save-status"
      data-status={problem ? 'failed' : 'saved'}
      data-testid="save-status"
      title={hint}
    >
      {problem ?? name ?? 'Not in a file'}
      {edited && <i aria-label="Edited" />}
    </span>
  );
}
