import { useState } from 'react';
import { variationCandidates } from '../../procedural/variation.ts';
import { deviceDef, type NumberParam, paramDef } from '../../project/params.ts';
import type { Clip, VariationGenerator, VariationValue } from '../../project/schema.ts';
import { useApp, useProject } from '../app.ts';
import { saveWavs } from '../export.ts';
import { Button, Checkbox, IconButton, Icons, ParamField, Toggle } from '../kit/index.tsx';
import { Waveform } from '../Waveform.tsx';
import { matchedGains, renderWith, useCandidates } from './candidates.ts';
import { SeedRow } from './SeedRow.tsx';

export function VariationSection({
  generator: g,
  clip,
}: {
  generator: VariationGenerator;
  /** the sound the candidates are heard with */
  clip: Clip | undefined;
}) {
  const app = useApp();
  const { session, player, platform } = app;
  const project = useProject();
  const [match, setMatch] = useState(true);
  const [heard, setHeard] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { files, error: renderError, stale } = useCandidates(project, clip, g);
  const candidates = variationCandidates(project, g);
  const gains = files && match ? matchedGains(files) : null;

  const defOf = (v: { deviceId: string; param: string }) => {
    const device = project.devices.find((d) => d.id === v.deviceId);
    const def = device && paramDef(device.type, v.param);
    return device && def?.kind === 'number'
      ? { def, name: `${deviceDef(device.type).label} ${def.label}` }
      : null;
  };
  const describe = (values: readonly VariationValue[]) =>
    values.map((v) => ({ key: `${v.deviceId}.${v.param}`, ...show(defOf(v), v.value) }));

  const play = (i: number) => {
    const file = files?.[i];
    if (!file) return;
    setHeard(`candidate-${i}`);
    void player.playBuffer(file.left, file.right, file.sampleRate, gains?.[i] ?? 1);
  };
  const exportAll = () =>
    files &&
    saveWavs(
      platform,
      files.map((file, i) => ({ name: `${clip?.name ?? 'sound'}-${g.seed}-${i + 1}`, file })),
      `${project.name}-candidates-${g.seed}`,
      16,
    );
  const withSaved = async (id: string, then: 'play' | 'export') => {
    const saved = g.saved.find((s) => s.id === id);
    if (!saved || !clip) return;
    setError(null);
    try {
      const file = await renderWith(app, project, clip, saved.values);
      if (then === 'export') await saveWavs(platform, [{ name: saved.name, file }], saved.name, 16);
      else {
        setHeard(id);
        await player.playBuffer(file.left, file.right, file.sampleRate, 1);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="section" aria-label="Candidates" data-testid="variation">
      <h3>Candidates</h3>
      <SeedRow seed={g.seed} generatorId={g.id} label="Candidates" />
      {g.items.map((item) => {
        const found = defOf(item);
        if (!found) return null;
        const base = { generatorId: g.id, deviceId: item.deviceId, param: item.param };
        const bound = (end: 'min' | 'max') => (
          <ParamField
            def={{ ...found.def, default: found.def[end] } satisfies NumberParam}
            label={`${found.name} ${end}`}
            value={item[end]}
            disabled={item.locked}
            edit={(v) => [
              {
                op: 'variation.setItem',
                ...base,
                [end]: v,
                // one end pushes the other
                ...(end === 'min' && v > item.max ? { max: v } : {}),
                ...(end === 'max' && v < item.min ? { min: v } : {}),
              },
            ]}
            testId={`vary-${item.param}-${end}`}
          />
        );
        return (
          <div className="vary-item" key={`${item.deviceId}.${item.param}`}>
            <span title={found.name}>{found.def.label}</span>
            {bound('min')}
            {bound('max')}
            <Toggle
              label={item.locked ? `Unlock ${found.name}` : `Lock ${found.name} at its value`}
              value={item.locked}
              onChange={(locked) =>
                session.run('Lock parameter', [{ op: 'variation.setItem', ...base, locked }])
              }
            >
              {item.locked ? Icons.lock : Icons.unlock}
            </Toggle>
            <IconButton
              label={`Stop varying ${found.name}`}
              variant="ghost"
              onClick={() => session.run('Stop varying', [{ op: 'variation.removeItem', ...base }])}
            >
              {Icons.close}
            </IconButton>
          </div>
        );
      })}
      {!clip && <p className="note-text">Add a clip with a note to hear the candidates.</p>}
      {(error ?? renderError) && (
        <p className="note-text" data-tone="error" role="alert">
          {error ?? renderError}
        </p>
      )}
      {clip && g.items.length > 0 && (
        <>
          <div className="candidates">
            {candidates.map((c) => {
              const file = files?.[c.index];
              const n = c.index + 1;
              return (
                <article
                  key={c.index}
                  className="candidate"
                  data-heard={heard === `candidate-${c.index}` || undefined}
                  data-testid={`candidate-${c.index}`}
                >
                  <button
                    type="button"
                    className="candidate-play"
                    aria-label={`Play candidate ${n}`}
                    disabled={!file || stale}
                    onClick={() => play(c.index)}
                  >
                    <b>{n}</b>
                    <Waveform data={file?.left ?? null} height={28} fill />
                    <small data-tone={file?.analysis.clipped ? 'error' : undefined}>
                      {file
                        ? file.analysis.silent
                          ? 'Silent'
                          : `${file.analysis.peakDb.toFixed(1)} dB`
                        : '…'}
                    </small>
                  </button>
                  <dl>
                    {describe(c.values).map((v) => (
                      <div key={v.key}>
                        <dt>{v.label}</dt>
                        <dd>{v.text}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="candidate-actions">
                    <Button
                      onClick={() =>
                        session.run(`Adopt candidate ${n}`, [
                          { op: 'variation.adopt', generatorId: g.id, candidate: c.index },
                        ])
                      }
                    >
                      Adopt
                    </Button>
                    <Button
                      variant="ghost"
                      tip="Keep this candidate with its seed and values"
                      onClick={() =>
                        session.run(`Keep candidate ${n}`, [
                          {
                            op: 'variation.save',
                            generatorId: g.id,
                            candidate: c.index,
                            name: `${clip.name} ${g.saved.length + 1}`,
                          },
                        ])
                      }
                    >
                      Keep
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
          <div className="row">
            <Checkbox
              label="Match loudness while listening"
              value={match}
              onChange={setMatch}
              tip="Plays the candidates equally loud. Files keep their own level"
            >
              Match loudness
            </Checkbox>
            <span className="spacer" />
            <Button
              disabled={!files || stale}
              onClick={exportAll}
              tip="Save the four candidates as WAV"
            >
              Export 4
            </Button>
          </div>
        </>
      )}
      {g.saved.length > 0 && (
        <ul className="saved" aria-label="Kept candidates">
          {g.saved.map((s) => (
            <li key={s.id} data-heard={heard === s.id || undefined}>
              <span
                title={`Seed ${s.seed}, candidate ${s.candidate + 1}\n${describe(s.values)
                  .map((v) => `${v.label} ${v.text}`)
                  .join('\n')}`}
              >
                {s.name}
              </span>
              <IconButton
                label={`Play ${s.name}`}
                variant="ghost"
                disabled={!clip}
                onClick={() => void withSaved(s.id, 'play')}
              >
                {Icons.play}
              </IconButton>
              <IconButton
                label={`Use ${s.name}`}
                variant="ghost"
                onClick={() =>
                  session.run(`Use ${s.name}`, [
                    { op: 'variation.recall', generatorId: g.id, savedId: s.id },
                  ])
                }
              >
                {Icons.check}
              </IconButton>
              <IconButton
                label={`Export ${s.name}`}
                variant="ghost"
                disabled={!clip}
                onClick={() => void withSaved(s.id, 'export')}
              >
                {Icons.save}
              </IconButton>
              <IconButton
                label={`Delete ${s.name}`}
                variant="ghost"
                onClick={() =>
                  session.run(`Delete ${s.name}`, [
                    { op: 'variation.removeSaved', generatorId: g.id, savedId: s.id },
                  ])
                }
              >
                {Icons.close}
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function show(found: { def: NumberParam } | null, value: number) {
  if (!found) return { label: '?', text: String(value) };
  const { def } = found;
  const { factor = 1, unit = def.unit, precision = def.precision } = def.display ?? {};
  return {
    label: def.label,
    text: `${Number((value * factor).toFixed(precision))} ${unit}`.trim(),
  };
}
