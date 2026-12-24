import type { Clip, Note } from '../../project/schema.ts';
import { useApp, useProject, useView } from '../app.ts';
import { startDrag } from '../kit/drag.ts';
import { editNotes } from './note-edits.ts';

const HEIGHT = 48;

/** One bar per note; dragging one up or down moves the whole selection with it. */
export function VelocityLane({
  clip,
  notes,
  scale,
  width,
  keysWidth,
}: {
  clip: Clip;
  notes: readonly Note[];
  scale: number;
  width: number;
  keysWidth: number;
}) {
  const { session, view } = useApp();
  const project = useProject();
  const noteIds = useView((v) => v.noteIds);
  const drag = (e: React.PointerEvent, note: Note) => {
    if (e.button !== 0) return;
    const ids = noteIds.includes(note.id) ? noteIds : [note.id];
    if (ids !== noteIds) view.set({ noteIds: ids });
    const moving = notes.filter((n) => ids.includes(n.id));
    const commands = (dy: number) =>
      editNotes(project, clip, moving, (n) => ({
        velocity: Math.min(127, Math.max(1, Math.round(n.velocity - (dy * 127) / HEIGHT))),
      }));
    startDrag(e, {
      threshold: 1,
      move: (m) => session.preview(commands(m.dy)),
      end: (last) => {
        if (last) session.run('Velocity', commands(last.dy));
        else session.dropPreview();
      },
    });
  };
  return (
    <div className="velocity" style={{ width: keysWidth + width, height: HEIGHT }}>
      <span style={{ width: keysWidth }}>Vel</span>
      {notes.map((n) => (
        <div
          key={n.id}
          className="velocity-bar"
          data-velocity={n.id}
          data-selected={noteIds.includes(n.id) || undefined}
          data-locked={n.locked || undefined}
          title={`Velocity ${n.velocity}`}
          style={{ left: keysWidth + n.start * scale }}
          onPointerDown={(e) => drag(e, n)}
        >
          <i style={{ height: `${(n.velocity / 127) * 100}%` }} />
        </div>
      ))}
    </div>
  );
}
