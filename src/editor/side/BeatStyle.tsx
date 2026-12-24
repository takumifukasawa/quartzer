import { GROOVES } from '../../procedural/beat-grooves.ts';
import { BEAT_STYLES, type BeatStyle } from '../../project/beat-rules.ts';
import type { BeatGenerator } from '../../project/schema.ts';
import { useApp } from '../app.ts';
import { Select } from '../kit/index.tsx';

const ITEMS = BEAT_STYLES.map((id) => ({
  id,
  label: id[0]!.toUpperCase() + id.slice(1),
  hint: `${GROOVES[id].bpm} BPM`,
  title: `Usually around ${GROOVES[id].bpm} BPM. The tempo of the project stays as it is`,
}));

/** The rhythm to start from; its usual swing comes with it. */
export function BeatStyleRow({ g }: { g: BeatGenerator }) {
  const { session } = useApp();
  return (
    <div className="rule-row">
      <span>Style</span>
      <Select
        label="Beat style"
        items={ITEMS}
        value={g.style}
        onChange={(id) => {
          const style = id as BeatStyle;
          session.run('Beat style', [
            { op: 'generator.update', generatorId: g.id, style, swing: GROOVES[style].swing },
          ]);
        }}
      />
    </div>
  );
}
