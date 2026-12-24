import type { Problem } from '../../project/problems.ts';

export function ProblemList({ problems }: { problems: readonly Problem[] }) {
  return (
    <ul className="problems" role="alert">
      {problems.slice(0, 50).map((p, i) => (
        <li key={i}>
          {p.op !== undefined && <code>{`#${(p.index ?? 0) + 1} ${p.op}`}</code>}
          {p.targetId && <code>{p.targetId}</code>}
          <span>{p.message}</span>
          {p.path && <small>{p.path}</small>}
        </li>
      ))}
      {problems.length > 50 && <li>and {problems.length - 50} more</li>}
    </ul>
  );
}
