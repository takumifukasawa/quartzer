import { useState } from 'react';
import { warnings } from '../../engine/analyze.ts';
import { compile } from '../../engine/compile.ts';
import type { RenderMode } from '../../engine/render.ts';
import type { BitDepth } from '../../engine/wav.ts';
import {
  clipDurationSeconds,
  clipStartSeconds,
  projectEndSeconds,
} from '../../procedural/resolve.ts';
import { formatSeconds, ticksToSeconds } from '../../project/time.ts';
import { useApp } from '../app.ts';
import { type NamedFile, saveWavs } from '../export.ts';
import { Button, Checkbox, Dialog, Segmented } from '../kit/index.tsx';
import { Waveform } from '../Waveform.tsx';

type Source = 'mix' | 'stems';
type Range = 'loop' | 'project' | 'clip';
type Done = { files: NamedFile[]; mode: RenderMode };

export function ExportDialog() {
  const app = useApp();
  const { session, view, player, platform } = app;
  const [project] = useState(() => session.get().project);
  const clip = project.clips.find((c) => c.id === view.get().clipId);
  const anySolo = project.tracks.some((t) => t.solo);
  const [source, setSource] = useState<Source>('mix');
  const [range, setRange] = useState<Range>(
    project.loop.enabled ? 'loop' : clip ? 'clip' : 'project',
  );
  const [mode, setMode] = useState<RenderMode>(project.loop.enabled ? 'loop' : 'one-shot');
  const [tracks, setTracks] = useState(
    () => new Set(project.tracks.filter((t) => !t.mute && (!anySolo || t.solo)).map((t) => t.id)),
  );
  const [rate, setRate] = useState(48000);
  const [bits, setBits] = useState<BitDepth>(16);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  const { bpm } = project.tempo;
  const span = {
    loop: () => [ticksToSeconds(project.loop.start, bpm), ticksToSeconds(project.loop.end, bpm)],
    project: () => [0, projectEndSeconds(project)],
    clip: () => {
      const start = clip ? clipStartSeconds(project, clip) : 0;
      return [start, start + (clip ? clipDurationSeconds(project, clip) : 0)];
    },
  }[range]() as [number, number];
  const change =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setDone(null);
      setError(null);
    };
  const title = range === 'clip' && clip ? clip.name : project.name;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const files = await app.render({
        plan: compile(project),
        sampleRate: rate,
        start: span[0],
        end: span[1],
        mode,
        stems: source === 'stems',
        trackIds: project.tracks.filter((t) => tracks.has(t.id)).map((t) => t.id),
        clipId: range === 'clip' ? clip?.id : undefined,
        trim: true,
      });
      setDone({
        mode,
        files: files.map((file) => ({
          file,
          name: file.trackId
            ? `${title}-${project.tracks.find((t) => t.id === file.trackId)?.name ?? file.trackId}`
            : title,
        })),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  /** the end and the start again, joined as a game would join them */
  const playSeam = ({ file }: NamedFile) => {
    const n = Math.min(file.left.length, file.sampleRate);
    const join = (x: Float32Array) => {
      const out = new Float32Array(n * 2);
      out.set(x.subarray(x.length - n), 0);
      out.set(x.subarray(0, n), n);
      return out;
    };
    void player.playBuffer(join(file.left), join(file.right), file.sampleRate, 1);
  };
  const close = () => {
    player.stop();
    view.set({ dialog: null });
  };

  return (
    <Dialog
      title="Export WAV"
      width={600}
      onClose={close}
      footer={
        <>
          <span className="note-text">
            {formatSeconds(span[0])} – {formatSeconds(span[1])}
            {mode === 'loop' ? ', exact length' : ', then the tail'}
          </span>
          <span className="spacer" />
          <Button
            variant={done ? 'default' : 'primary'}
            disabled={busy || !tracks.size || span[1] <= span[0]}
            onClick={() => void run()}
          >
            {busy ? 'Rendering…' : 'Render'}
          </Button>
          {done && (
            <Button
              variant="primary"
              onClick={() => void saveWavs(platform, done.files, title, bits)}
            >
              {done.files.length > 1 ? `Save ${done.files.length} as ZIP` : 'Save WAV'}
            </Button>
          )}
        </>
      }
    >
      <div className="form">
        <span>Files</span>
        <Segmented
          aria-label="Files"
          items={[
            { id: 'mix', label: 'Mix', tip: 'One file, with the master volume' },
            { id: 'stems', label: 'Stems', tip: 'One file per track, before the master volume' },
          ]}
          value={source}
          onChange={change((v: string) => setSource(v as Source))}
        />
        <span>Range</span>
        <Segmented
          aria-label="Range"
          items={[
            { id: 'loop', label: 'Loop range' },
            { id: 'project', label: 'Whole project' },
            ...(clip ? [{ id: 'clip', label: `Clip “${clip.name}”` }] : []),
          ]}
          value={range}
          onChange={change((v: string) => {
            setRange(v as Range);
            setMode(v === 'loop' ? 'loop' : 'one-shot');
          })}
        />
        <span>Ending</span>
        <Segmented
          aria-label="Ending"
          items={[
            {
              id: 'loop',
              label: 'Seamless loop',
              tip: 'Exact length; the tail runs into the start',
            },
            { id: 'one-shot', label: 'With tail', tip: 'Until the sound has died away' },
          ]}
          value={mode}
          onChange={change((v: string) => setMode(v as RenderMode))}
        />
        <span>Format</span>
        <div className="row">
          <Segmented
            aria-label="Sample rate"
            items={[
              { id: '48000', label: '48 kHz' },
              { id: '44100', label: '44.1 kHz' },
            ]}
            value={String(rate)}
            onChange={change((v: string) => setRate(Number(v)))}
          />
          <Segmented
            aria-label="Bit depth"
            items={[
              { id: '16', label: '16-bit' },
              { id: '24', label: '24-bit' },
            ]}
            value={String(bits)}
            onChange={(v) => setBits(Number(v) as BitDepth)}
          />
        </div>
        <span>Tracks</span>
        <div className="row wrap">
          {project.tracks.map((t) => (
            <Checkbox
              key={t.id}
              label={t.name}
              value={tracks.has(t.id)}
              onChange={change((on: boolean) =>
                setTracks((s) => {
                  const next = new Set(s);
                  if (on) next.add(t.id);
                  else next.delete(t.id);
                  return next;
                }),
              )}
            >
              {t.name}
            </Checkbox>
          ))}
        </div>
      </div>
      {error && (
        <p className="note-text" data-tone="error" role="alert">
          {error}
        </p>
      )}
      {done && (
        <ul className="results" data-testid="results">
          {done.files.map((f, i) => {
            const { analysis: a } = f.file;
            const found = warnings(a);
            return (
              <li key={i}>
                <div className="result-text">
                  <b>{f.name}</b>
                  <span>
                    {formatSeconds(a.seconds)} · {a.frames.toLocaleString('en-US')} samples · peak{' '}
                    {Number.isFinite(a.peakDb) ? `${a.peakDb.toFixed(1)} dB` : '−∞'}
                  </span>
                  {found.map((w) => (
                    <em key={w}>{w}</em>
                  ))}
                </div>
                <Waveform data={f.file.left} height={32} />
                <Button
                  onClick={() =>
                    void player.playBuffer(f.file.left, f.file.right, f.file.sampleRate, 1)
                  }
                >
                  Play
                </Button>
                {done.mode === 'loop' && (
                  <Button tip="Play the last second, then the first" onClick={() => playSeam(f)}>
                    Play seam
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}
