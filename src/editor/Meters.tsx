import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { gainToDb } from '../engine/dsp/math.ts';
import { useApp } from './app.ts';

type Listener = (level: number) => void;
type Hub = { listen: (id: string, listener: Listener) => () => void };
const MASTER = 'master!';
const HubContext = createContext<Hub | null>(null);

/** Reads the levels once per frame and hands them to every meter. */
export function MeterProvider({ children }: { children: React.ReactNode }) {
  const { player } = useApp();
  const listeners = useRef(new Map<string, Set<Listener>>());
  useEffect(() => {
    let frame = 0;
    const read = () => {
      const { tracks, master } = player.takeLevels();
      for (const [id, set] of listeners.current)
        for (const l of set) l(id === MASTER ? master : (tracks[id] ?? 0));
      frame = requestAnimationFrame(read);
    };
    read();
    return () => cancelAnimationFrame(frame);
  }, [player]);
  const hub = useMemo<Hub>(
    () => ({
      listen: (id, listener) => {
        const set = listeners.current.get(id) ?? new Set();
        listeners.current.set(id, set.add(listener));
        return () => set.delete(listener);
      },
    }),
    [],
  );
  return <HubContext value={hub}>{children}</HubContext>;
}

/** -60..+6 dB on a line */
const position = (gain: number) => Math.min(1, Math.max(0, (gainToDb(gain) + 60) / 66));

/** The real output level. Above 0 dBFS a mark stays on until it is clicked. */
export function Meter({ trackId, vertical }: { trackId?: string; vertical?: boolean }) {
  const hub = useContext(HubContext);
  const fill = useRef<HTMLDivElement>(null);
  const [clipped, setClipped] = useState(false);
  const id = trackId ?? MASTER;
  const isMaster = trackId === undefined;
  useEffect(() => {
    let shown = 0;
    let was = -1;
    return hub?.listen(id, (level) => {
      shown = Math.max(level, shown * 0.9);
      const p = position(shown);
      if (p !== was && fill.current) {
        fill.current.style.clipPath = vertical
          ? `inset(${(1 - p) * 100}% 0 0 0)`
          : `inset(0 ${(1 - p) * 100}% 0 0)`;
        was = p;
      }
      if (isMaster && level > 1) setClipped(true);
    });
  }, [hub, id, vertical, isMaster]);
  return (
    <div className="meter" data-vertical={vertical || undefined}>
      <div className="meter-scale">
        <div className="meter-fill" ref={fill} style={{ clipPath: 'inset(100%)' }} />
      </div>
      {isMaster && (
        <button
          type="button"
          className="meter-clip"
          data-on={clipped || undefined}
          aria-label={clipped ? 'Output clipped, press to clear' : 'No clipping'}
          title={clipped ? 'The output went above 0 dBFS. Click to clear' : 'No clipping'}
          onClick={() => setClipped(false)}
        />
      )}
    </div>
  );
}
