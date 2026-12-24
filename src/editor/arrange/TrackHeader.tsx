import { useState } from 'react';
import { TRACK_PARAMS } from '../../project/params.ts';
import type { Track } from '../../project/schema.ts';
import { useApp, useView } from '../app.ts';
import { IconButton, Icons, ParamField, TextField, Toggle } from '../kit/index.tsx';
import { Meter } from '../Meters.tsx';

export function TrackHeader({ track, number }: { track: Track; number: number }) {
  const { session, view } = useApp();
  const selected = useView((v) => v.trackId === track.id);
  const [name, setName] = useState<string | null>(null);
  const trackId = track.id;
  const rename = () => {
    const next = name?.trim().slice(0, 80);
    if (next && next !== track.name)
      session.run('Rename track', [{ op: 'track.update', trackId, name: next }]);
    setName(null);
  };
  return (
    <div
      className="track-header"
      data-selected={selected || undefined}
      data-color={track.color}
      data-testid={`track-${trackId}`}
      onPointerDown={() =>
        view.get().trackId !== trackId && view.set({ trackId, clipId: null, noteIds: [] })
      }
    >
      <div className="track-title">
        <b>{number}</b>
        {name === null ? (
          <button
            type="button"
            className="track-name"
            title="Double-click to rename"
            aria-pressed={selected}
            onDoubleClick={() => setName(track.name)}
          >
            {track.name}
          </button>
        ) : (
          <TextField
            aria-label="Track name"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={rename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') rename();
              if (e.key === 'Escape') setName(null);
            }}
          />
        )}
        <IconButton
          label={`Remove ${track.name}`}
          variant="ghost"
          onClick={() => session.run('Remove track', [{ op: 'track.remove', trackId }])}
        >
          {Icons.close}
        </IconButton>
      </div>
      <div className="track-line">
        <ParamField
          def={TRACK_PARAMS.gain}
          label={`${track.name} volume`}
          value={track.gain}
          edit={(gain) => [{ op: 'track.update', trackId, gain }]}
          testId={`gain-${trackId}`}
        />
        <ParamField
          def={TRACK_PARAMS.pan}
          label={`${track.name} pan`}
          value={track.pan}
          edit={(pan) => [{ op: 'track.update', trackId, pan }]}
        />
        <Toggle
          label={`Mute ${track.name}`}
          tone="mute"
          value={track.mute}
          onChange={(mute) => session.run('Mute', [{ op: 'track.update', trackId, mute }])}
        >
          M
        </Toggle>
        <Toggle
          label={`Solo ${track.name}`}
          tone="solo"
          value={track.solo}
          onChange={(solo) => session.run('Solo', [{ op: 'track.update', trackId, solo }])}
        >
          S
        </Toggle>
      </div>
      <Meter trackId={trackId} vertical />
    </div>
  );
}
