import { MASTER_GAIN, TRACK_PARAMS } from '../../project/params.ts';
import { useApp, useProject, useView } from '../app.ts';
import { Fader, ParamField, ParamKnob, Toggle } from '../kit/index.tsx';
import { Meter } from '../Meters.tsx';

/** dB marks; the fader and the meter share the scale */
const MARKS = [6, 0, -6, -12, -24, -36, -48, -60];

function Levels({ children }: { children: React.ReactNode }) {
  return (
    <div className="levels">
      {children}
      <ol className="marks" aria-hidden="true">
        {MARKS.map((db) => (
          <li key={db} style={{ bottom: `${((db + 60) / 66) * 100}%` }}>
            {Math.abs(db)}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Mixer() {
  const { session, view } = useApp();
  const project = useProject();
  const selected = useView((v) => v.trackId);
  return (
    <div className="mixer">
      {project.tracks.map((t) => (
        <section
          key={t.id}
          className="strip"
          data-color={t.color}
          data-selected={t.id === selected || undefined}
          aria-label={t.name}
          onPointerDown={() =>
            t.id !== selected && view.set({ trackId: t.id, clipId: null, noteIds: [] })
          }
        >
          <h3 title={t.name}>{t.name}</h3>
          <ParamKnob
            def={TRACK_PARAMS.pan}
            label={`${t.name} pan`}
            value={t.pan}
            edit={(pan) => [{ op: 'track.update', trackId: t.id, pan }]}
          />
          <Levels>
            <Fader
              def={TRACK_PARAMS.gain}
              label={`${t.name} volume`}
              value={t.gain}
              edit={(gain) => [{ op: 'track.update', trackId: t.id, gain }]}
            />
            <Meter trackId={t.id} vertical />
          </Levels>
          <ParamField
            def={TRACK_PARAMS.gain}
            label={`${t.name} volume`}
            value={t.gain}
            edit={(gain) => [{ op: 'track.update', trackId: t.id, gain }]}
          />
          <div className="strip-toggles">
            <Toggle
              label={`Mute ${t.name}`}
              tone="mute"
              value={t.mute}
              onChange={(mute) =>
                session.run('Mute', [{ op: 'track.update', trackId: t.id, mute }])
              }
            >
              M
            </Toggle>
            <Toggle
              label={`Solo ${t.name}`}
              tone="solo"
              value={t.solo}
              onChange={(solo) =>
                session.run('Solo', [{ op: 'track.update', trackId: t.id, solo }])
              }
            >
              S
            </Toggle>
          </div>
        </section>
      ))}
      <section className="strip master" aria-label="Master">
        <h3>Master</h3>
        <Levels>
          <Fader
            def={MASTER_GAIN}
            label="Master volume"
            value={project.master.gain}
            edit={(gain) => [{ op: 'master.set', gain }]}
          />
          <Meter vertical />
        </Levels>
        <ParamField
          def={MASTER_GAIN}
          value={project.master.gain}
          edit={(gain) => [{ op: 'master.set', gain }]}
        />
      </section>
    </div>
  );
}
