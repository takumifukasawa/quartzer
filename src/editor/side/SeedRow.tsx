import { randomSeed, useApp } from '../app.ts';
import { EditField, IconButton, Icons } from '../kit/index.tsx';

export function SeedRow({
  seed,
  generatorId,
  label,
}: {
  seed: number;
  generatorId: string;
  label: string;
}) {
  const { session } = useApp();
  return (
    <div className="rule-row">
      <span>Seed</span>
      <EditField
        label={`${label} seed`}
        value={seed}
        spec={{ step: 1, snap: 1, precision: 0 }}
        edit={(v) => [
          {
            op: 'generator.update',
            generatorId,
            seed: Math.min(0xffffffff, Math.max(0, Math.round(v))),
          },
        ]}
        tip="The same seed gives the same result. Click to type"
        testId="seed"
      />
      <IconButton
        label={`New ${label.toLowerCase()} seed`}
        onClick={() =>
          session.run('New seed', [{ op: 'generator.update', generatorId, seed: randomSeed() }])
        }
      >
        {Icons.dice}
      </IconButton>
    </div>
  );
}
