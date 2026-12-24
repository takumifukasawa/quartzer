import type { VariationGenerator } from '../../project/schema.ts';
import { useApp, useProject, useView } from '../app.ts';
import { Button } from '../kit/index.tsx';
import { ClipRules } from './ClipRules.tsx';
import { VariationSection } from './VariationSection.tsx';

/** Rules of what is selected: note rules of a clip, sound candidates of a track. */
export function SidePanel() {
  const { view } = useApp();
  const project = useProject();
  const trackId = useView((v) => v.trackId);
  const clipId = useView((v) => v.clipId);
  const clip = project.clips.find((c) => c.id === clipId);
  const variation = project.generators.find(
    (g): g is VariationGenerator => g.type === 'variation' && g.trackId === trackId,
  );
  const heard = clip ?? project.clips.find((c) => c.trackId === trackId);
  return (
    <aside className="side" aria-label="Rules and candidates">
      {clip?.timeBase === 'ticks' && <ClipRules clip={clip} />}
      {trackId &&
        (variation ? (
          <VariationSection key={variation.id} generator={variation} clip={heard} />
        ) : (
          <section className="section" aria-label="Candidates">
            <h3>Candidates</h3>
            <p className="note-text">
              Choose what may change with the wave button beside a knob in Devices. Four candidates
              then appear here.
            </p>
            <div className="row">
              <Button onClick={() => view.set({ tab: 'devices' })}>Show devices</Button>
            </div>
          </section>
        ))}
    </aside>
  );
}
