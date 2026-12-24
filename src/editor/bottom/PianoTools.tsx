import { useState } from 'react';
import { clipGenerators } from '../../procedural/resolve.ts';
import { isBeatNote } from '../../procedural/beat.ts';
import { patternStepOf } from '../../procedural/pattern.ts';
import type { Clip, Note } from '../../project/schema.ts';
import { TICKS_PER_BAR } from '../../project/time.ts';
import { useApp, useProject, useView } from '../app.ts';
import { Button, EditField, Icons, NumberField, Select, TextField, Toggle } from '../kit/index.tsx';
import { SECOND_SNAPS, TICK_SNAPS } from '../timeline.ts';
import { quantize } from '../shortcuts.ts';
import { editNotes, lockNotes } from './note-edits.ts';
import { PIANO_ZOOM } from './piano-zoom.ts';

export function PianoTools(p: {
  clip: Clip;
  notes: readonly Note[];
  zoom: number;
  onZoom: (v: number) => void;
}) {
  const app = useApp();
  const { session, view } = app;
  const project = useProject();
  const v = useView((x) => x);
  const [repeat, setRepeat] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const { clip, notes } = p;
  const seconds = clip.timeBase === 'seconds';
  const chosen = notes.filter((n) => v.noteIds.includes(n.id));
  const velocity = chosen[0]?.velocity ?? 100;
  const allLocked = chosen.length > 0 && chosen.every((n) => n.locked);
  const { pattern, beat, humanize } = clipGenerators(project, clip.id);
  const rename = () => {
    const next = name?.trim().slice(0, 80);
    if (next && next !== clip.name)
      session.run('Rename clip', [{ op: 'clip.update', clipId: clip.id, name: next }]);
    setName(null);
  };
  return (
    <div className="tools">
      <TextField
        className="clip-name-field"
        aria-label="Clip name"
        value={name ?? clip.name}
        onChange={(e) => setName(e.target.value)}
        onBlur={rename}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') setName(null);
        }}
      />
      <label className="field-length">
        Length
        {seconds ? (
          <EditField
            label="Clip length"
            value={Number((clip.duration * 1000).toFixed(1))}
            spec={{
              min: 5,
              max: 60000,
              step: 1,
              snap: 100,
              precision: 1,
              unit: 'ms',
              scale: 'log',
            }}
            edit={(ms) => [
              { op: 'clip.update', clipId: clip.id, duration: Number((ms / 1000).toFixed(4)) },
            ]}
            testId="clip-length"
          />
        ) : (
          <EditField
            label="Clip length"
            value={clip.duration / TICKS_PER_BAR}
            spec={{
              min: 0.25,
              max: 128,
              step: 0.25,
              snap: 1,
              precision: 2,
              unit: 'bars',
              scale: 'log',
            }}
            edit={(bars) => [
              {
                op: 'clip.update',
                clipId: clip.id,
                duration: Math.max(240, Math.round((bars * TICKS_PER_BAR) / 240) * 240),
              },
            ]}
            testId="clip-length"
          />
        )}
      </label>
      <Button
        tip="Play only this clip"
        onClick={() => app.audition(clip.id, repeat)}
        data-testid="audition"
      >
        Audition
      </Button>
      <Toggle label="Repeat the audition" value={repeat} onChange={setRepeat}>
        {Icons.loop}
      </Toggle>
      <span className="spacer" />
      <label className="field-velocity">
        Velocity
        <EditField
          label="Velocity of the selected notes"
          value={velocity}
          disabled={!chosen.length}
          spec={{ min: 1, max: 127, step: 1, snap: 10, precision: 0 }}
          edit={(to) =>
            editNotes(project, clip, chosen, (n) => ({
              velocity: Math.min(127, Math.max(1, Math.round(n.velocity + to - velocity))),
            }))
          }
        />
      </label>
      <Button
        tip="Move the selected notes, or all of them, to the grid (Q)"
        disabled={!notes.length || !(seconds ? v.snapSeconds : v.snapTicks)}
        onClick={() => quantize(app)}
      >
        Quantize
      </Button>
      <div className="field-zoom">
        <NumberField
          label="Quantize strength"
          value={Math.round(v.quantize * 100)}
          spec={{ min: 0, max: 100, step: 1, snap: 10, precision: 0, unit: '%' }}
          onChange={(to) => view.set({ quantize: to / 100 })}
          tip="How far Quantize moves the notes. 100% puts them on the grid"
        />
      </div>
      <Toggle
        label={
          pattern || beat || humanize
            ? allLocked
              ? 'Give the selected notes back to the rules'
              : 'Lock the selected notes against the rules'
            : 'Lock notes (for clips with rules)'
        }
        value={allLocked}
        disabled={!chosen.length}
        onChange={(locked) =>
          session.run(
            locked ? 'Lock notes' : 'Unlock notes',
            lockNotes(
              clip,
              chosen,
              locked,
              (id) => (!!pattern && patternStepOf(id) !== null) || (!!beat && isBeatNote(id)),
            ),
          )
        }
      >
        {allLocked ? Icons.lock : Icons.unlock}
      </Toggle>
      <Toggle
        label="Draw notes with one click (B)"
        value={v.draw}
        onChange={(draw) => view.set({ draw })}
      >
        {Icons.pencil}
      </Toggle>
      <Select
        label="Grid"
        items={seconds ? SECOND_SNAPS : TICK_SNAPS}
        value={String(seconds ? v.snapSeconds : v.snapTicks)}
        onChange={(id) =>
          view.set(seconds ? { snapSeconds: Number(id) } : { snapTicks: Number(id) })
        }
      />
      <div className="field-zoom">
        <NumberField
          label="Clip zoom"
          typed={false}
          value={p.zoom}
          spec={{ ...PIANO_ZOOM, step: 0.1, snap: 1, precision: 1, scale: 'log', unit: '×' }}
          onChange={p.onZoom}
          tip="Zoom (⌘ or ⌥ + wheel)"
        />
      </div>
      <Button tip="Show the whole clip" onClick={() => p.onZoom(1)}>
        Fit
      </Button>
    </div>
  );
}
