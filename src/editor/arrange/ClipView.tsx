import { memo, useMemo } from 'react';
import {
  clipDurationSeconds,
  clipStartSeconds,
  resolveClipNotes,
} from '../../procedural/resolve.ts';
import type { Clip, Project } from '../../project/schema.ts';
import { clipWave } from './clip-wave.ts';

/** A clip with its notes as they will sound. */
export const ClipView = memo(function ClipView({
  project,
  clip,
  zoom,
  selected,
  color,
}: {
  project: Project;
  clip: Clip;
  zoom: number;
  selected: boolean;
  color: number;
}) {
  const notes = useMemo(() => resolveClipNotes(project, clip), [project, clip]);
  const wave = useMemo(() => clipWave(project, clip, notes), [project, clip, notes]);
  const pitches = notes.map((n) => n.pitch);
  const low = Math.min(...pitches, 127) - 2;
  const span = Math.max(12, Math.max(...pitches, 0) + 2 - low);
  const width = Math.max(4, clipDurationSeconds(project, clip) * zoom);
  return (
    <div
      className="clip"
      data-clip={clip.id}
      data-color={color}
      data-selected={selected || undefined}
      data-testid={`clip-${clip.id}`}
      style={{ left: clipStartSeconds(project, clip) * zoom, width }}
      title={`${clip.name}: drag to move, ⌥ drag to copy, drag the right edge to resize`}
    >
      <span className="clip-name">
        {clip.name}
        {project.generators.some((g) => g.type !== 'variation' && g.clipId === clip.id) && (
          <i title="Has rules" />
        )}
      </span>
      {wave ? (
        <svg
          className="clip-wave"
          viewBox={`0 0 ${clip.duration} 1`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d={wave} />
        </svg>
      ) : (
        <svg viewBox={`0 0 ${clip.duration} ${span}`} preserveAspectRatio="none" aria-hidden="true">
          {notes.map((n) => (
            <rect
              key={n.id}
              x={n.start}
              y={span - (n.pitch - low) - 1}
              width={Math.max(n.duration, clip.duration / width)}
              height={1}
            />
          ))}
        </svg>
      )}
      <div className="clip-edge" data-edge />
    </div>
  );
});
