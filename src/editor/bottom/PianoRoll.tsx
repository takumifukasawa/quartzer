import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Command } from '../../commands/batch.ts';
import { clipStartSeconds, resolveClipNotes } from '../../procedural/resolve.ts';
import type { Clip, Note } from '../../project/schema.ts';
import { ticksToSeconds, TICKS_PER_SIXTEENTH } from '../../project/time.ts';
import { useApp, useProject, useView } from '../app.ts';
import { type DragMove, startDrag } from '../kit/drag.ts';
import { Playhead } from '../Playhead.tsx';
import { snapClipTime } from '../timeline.ts';
import { editNotes, isBlackKey, keyName, pitchName } from './note-edits.ts';
import { pianoGrid, pianoGridStyle } from './piano-grid.ts';
import { usePianoZoom } from './piano-zoom.ts';
import { PianoNavigator, PianoRuler } from './PianoRuler.tsx';
import { PianoTools } from './PianoTools.tsx';
import { VelocityLane } from './VelocityLane.tsx';

const ROW = 14;
const KEYS = 52;
const EDGE = 6;
const PITCHES = Array.from({ length: 128 }, (_, i) => 127 - i);
const KICK = 36;
const DEFAULT_VELOCITY = 100;

type Box = { left: number; top: number; width: number; height: number };

export function PianoRoll({ clip }: { clip: Clip }) {
  const { session, view, player } = useApp();
  const project = useProject();
  const v = useView((x) => x);
  const { draw } = v;
  const [box, setBox] = useState<Box | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const clicked = useRef({ id: '', at: 0 });

  const notes = useMemo(() => resolveClipNotes(project, clip), [project, clip]);
  const selected = useMemo(() => new Set(v.noteIds), [v.noteIds]);
  const { bpm } = project.tempo;
  const seconds = clip.timeBase === 'seconds';
  const zoom = usePianoZoom(scroller, clip.duration, KEYS);
  const { scale } = zoom;
  const nameOf = useMemo(() => keyName(project, clip.trackId), [project, clip.trackId]);
  const drums = nameOf(KICK) !== pitchName(KICK);
  const width = clip.duration * scale;
  const grid = pianoGrid(clip.timeBase, scale, seconds ? v.snapSeconds : v.snapTicks);
  const shortest = seconds ? 0.001 : 10;

  // open on the notes, or around C4 in an empty clip
  const [first] = useState(notes);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const pitches = first.map((n) => n.pitch);
    const middle = pitches.length
      ? (Math.min(...pitches) + Math.max(...pitches)) / 2
      : drums
        ? 43
        : 62;
    el.scrollTop = (127 - middle) * ROW - (el.clientHeight - 68) / 2;
    el.scrollLeft = 0;
  }, [first, drums]);

  const at = (clientX: number, clientY: number) => {
    const r = (area.current as HTMLElement).getBoundingClientRect();
    return {
      time: (clientX - r.left) / scale,
      pitch: Math.min(127, Math.max(0, 127 - Math.floor((clientY - r.top) / ROW))),
      x: clientX - r.left,
      y: clientY - r.top,
    };
  };
  const step = seconds ? v.snapSeconds || 0.01 : v.snapTicks || TICKS_PER_SIXTEENTH;
  const cell = (time: number) => {
    const snap = seconds ? v.snapSeconds : v.snapTicks;
    const t = snap ? Math.floor(time / snap + 1e-6) * snap : time;
    return Math.max(0, seconds ? Number(t.toFixed(4)) : Math.round(t));
  };
  const audition = (pitch: number, velocity = DEFAULT_VELOCITY) => {
    if (!player.get().playing) void player.preview(clip.trackId, pitch, velocity);
  };

  /** adds a note under the pointer; dragging on makes it longer */
  const addNote = (e: React.PointerEvent | React.MouseEvent, drag: boolean) => {
    const p = at(e.clientX, e.clientY);
    const start = cell(p.time);
    if (start >= clip.duration) return;
    const before = new Set(clip.notes.map((n) => n.id));
    const length = seconds ? Math.max(step, 0.1) : step;
    const command = (m: DragMove | null): Command[] => {
      const until = m ? snapClipTime(p.time + m.dx / scale, clip.timeBase, v, m.event.metaKey) : 0;
      const duration =
        Math.max(shortest, m ? until - start : 0) > shortest ? until - start : length;
      return [
        {
          op: 'note.add',
          clipId: clip.id,
          pitch: p.pitch,
          start,
          duration: seconds ? Number(duration.toFixed(4)) : duration,
          velocity: DEFAULT_VELOCITY,
        },
      ];
    };
    const commit = (m: DragMove | null) => {
      session.run('Add note', command(m));
      const now = session.current().clips.find((c) => c.id === clip.id);
      const added = now?.notes.find((n) => !before.has(n.id));
      if (added) view.set({ noteIds: [added.id] });
    };
    audition(p.pitch);
    if (!drag) return commit(null);
    startDrag(e as React.PointerEvent, {
      move: (m) => session.preview(command(m)),
      end: (last, cancelled) => (cancelled ? session.dropPreview() : commit(last)),
    });
  };

  const dragNotes = (e: React.PointerEvent, note: Note, resize: boolean, ids: Set<string>) => {
    const moving = notes.filter((n) => ids.has(n.id));
    const commands = ({ dx, dy, event }: DragMove): Command[] => {
      const free = event.metaKey || event.ctrlKey;
      if (resize) {
        const end = snapClipTime(note.start + note.duration + dx / scale, clip.timeBase, v, free);
        const by = end - note.start - note.duration;
        return editNotes(project, clip, moving, (n) => ({
          duration: tidy(Math.max(shortest, n.duration + by)),
        }));
      }
      const first = Math.min(...moving.map((n) => n.start));
      const by = Math.max(
        -first,
        snapClipTime(note.start + dx / scale, clip.timeBase, v, free) - note.start,
      );
      const high = Math.max(...moving.map((n) => n.pitch));
      const low = Math.min(...moving.map((n) => n.pitch));
      const up = Math.min(127 - high, Math.max(-low, -Math.round(dy / ROW)));
      return editNotes(project, clip, moving, (n) => ({
        start: tidy(n.start + by),
        pitch: n.pitch + up,
      }));
    };
    const tidy = (x: number) => (seconds ? Number(x.toFixed(4)) : Math.round(x));
    let heard = note.pitch;
    startDrag(e, {
      move: (m) => {
        session.preview(commands(m));
        const pitch = note.pitch - Math.round(m.dy / ROW);
        if (!resize && pitch !== heard && pitch >= 0 && pitch <= 127)
          audition(pitch, note.velocity);
        heard = pitch;
      },
      end: (last) => {
        if (last) session.run(resize ? 'Resize notes' : 'Move notes', commands(last));
        else session.dropPreview();
      },
    });
  };

  const selectArea = (e: React.PointerEvent) => {
    const from = at(e.clientX, e.clientY);
    const keep = e.shiftKey ? v.noteIds : [];
    startDrag(e, {
      move: ({ event }) => {
        const to = at(event.clientX, event.clientY);
        const left = Math.min(from.x, to.x);
        const top = Math.min(from.y, to.y);
        const b = { left, top, width: Math.abs(to.x - from.x), height: Math.abs(to.y - from.y) };
        setBox(b);
        const inside = notes.filter((n) => {
          const y = (127 - n.pitch) * ROW;
          return (
            n.start * scale < b.left + b.width &&
            (n.start + n.duration) * scale > b.left &&
            y < b.top + b.height &&
            y + ROW > b.top
          );
        });
        view.set({ noteIds: [...new Set([...keep, ...inside.map((n) => n.id)])] });
      },
      end: (last) => {
        setBox(null);
        if (!last && !e.shiftKey) view.set({ noteIds: [] });
      },
    });
  };

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-note]');
    const note = notes.find((n) => n.id === target?.dataset.note);
    const double =
      e.timeStamp - clicked.current.at < 350 && clicked.current.id === (note?.id ?? '');
    clicked.current = { id: note?.id ?? '', at: double ? 0 : e.timeStamp };
    if (!note || !target) {
      if (draw || double) addNote(e, true);
      else selectArea(e);
      return;
    }
    if (double) {
      session.run('Delete note', [{ op: 'note.remove', clipId: clip.id, noteIds: [note.id] }]);
      return;
    }
    if (e.shiftKey) {
      const ids = selected.has(note.id)
        ? v.noteIds.filter((id) => id !== note.id)
        : [...v.noteIds, note.id];
      view.set({ noteIds: ids });
      return;
    }
    const ids = selected.has(note.id) ? selected : new Set([note.id]);
    if (ids !== selected) view.set({ noteIds: [note.id] });
    audition(note.pitch, note.velocity);
    const r = target.getBoundingClientRect();
    dragNotes(e, note, r.right - e.clientX < Math.min(EDGE, r.width / 3), ids);
  };

  const start = clipStartSeconds(project, clip);
  return (
    <div className="piano" data-color={project.tracks.find((t) => t.id === clip.trackId)?.color}>
      <PianoTools clip={clip} notes={notes} zoom={zoom.zoom} onZoom={zoom.zoomTo} />
      <PianoNavigator duration={clip.duration} zoom={zoom} scroller={scroller} keysWidth={KEYS} />
      <div className="piano-scroll" ref={scroller}>
        <PianoRuler clip={clip} grid={grid} zoom={zoom} scroller={scroller} keysWidth={KEYS} />
        <div className="piano-inner" style={{ width: KEYS + width }}>
          <div className="keys">
            {PITCHES.map((p) => (
              <button
                key={p}
                type="button"
                tabIndex={-1}
                data-black={isBlackKey(p) || undefined}
                data-silent={(drums && nameOf(p) === pitchName(p)) || undefined}
                aria-label={drums ? `${nameOf(p)}, ${pitchName(p)}` : pitchName(p)}
                onPointerDown={() => audition(p)}
              >
                {drums || p % 12 === 0 ? nameOf(p) : ''}
              </button>
            ))}
          </div>
          <div
            ref={area}
            className="notes"
            data-testid="notes"
            data-draw={draw || undefined}
            style={{ width, height: 128 * ROW, ...pianoGridStyle(grid, scale) }}
            onPointerDown={onDown}
          >
            {notes.map((n) => (
              <div
                key={n.id}
                className="note"
                data-note={n.id}
                data-selected={selected.has(n.id) || undefined}
                data-locked={n.locked || undefined}
                data-generated={!clip.notes.some((s) => s.id === n.id) || undefined}
                style={{
                  left: n.start * scale,
                  top: (127 - n.pitch) * ROW,
                  width: Math.max(3, n.duration * scale - 1),
                  height: ROW - 1,
                  opacity: 0.45 + (n.velocity / 127) * 0.55,
                }}
                title={`${nameOf(n.pitch)}, velocity ${n.velocity}${n.locked ? ', locked' : ''}`}
              >
                {n.duration * scale > 28 && nameOf(n.pitch)}
              </div>
            ))}
            {box && <div className="select-box" style={box} />}
            {notes.length === 0 && (
              <p className="empty" style={{ top: (127 - 66) * ROW }}>
                Double-click to add a note, then press Space to play
              </p>
            )}
            <Playhead
              toPx={(s) => {
                const t = seconds ? s - start : (s - start) / ticksToSeconds(1, bpm);
                return t >= 0 && t <= clip.duration ? t * scale : null;
              }}
            />
          </div>
        </div>
        <VelocityLane clip={clip} notes={notes} scale={scale} width={width} keysWidth={KEYS} />
      </div>
    </div>
  );
}
