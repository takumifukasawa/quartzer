import { useState } from 'react';
import type { Command } from '../../commands/batch.ts';
import { CHAIN_IDS, type ChainId, CHAINS } from '../../commands/chains.ts';
import { DRUM_PIECES, type DrumPiece } from '../../project/devices/drums.ts';
import {
  DEVICE_TYPES,
  deviceDef,
  type DeviceType,
  type NumberParam,
  paramDef,
} from '../../project/params.ts';
import { syncedParams, syncTarget } from '../../project/tempo-sync.ts';
import type { Device, VariationGenerator } from '../../project/schema.ts';
import { randomSeed, useApp, useProject } from '../app.ts';
import { IconButton, Icons, Menu, ParamKnob, Select, Toggle } from '../kit/index.tsx';
import { graphOf } from './device-curves.ts';
import { DrumPads } from './DrumPads.tsx';
import { DeviceGraph } from './DeviceGraph.tsx';
import { LayerList } from './LayerList.tsx';
import { PadSampleButton, PadWave } from './PadSample.tsx';
import { SampleButton, SampleView } from './SampleView.tsx';
import { SoundMenu } from './SoundMenu.tsx';

/** A useful first range around the value: a quarter of the parameter's range to each side. */
function rangeAround(def: NumberParam, value: number): { min: number; max: number } {
  const round = (v: number) =>
    Number(Math.min(def.max, Math.max(def.min, v)).toFixed(def.integer ? 0 : 4));
  if (def.scale === 'log') {
    const f = (def.max / def.min) ** 0.2;
    return { min: round(value / f), max: round(value * f) };
  }
  const by = (def.max - def.min) / 4;
  return { min: round(value - by), max: round(value + by) };
}

function Param({
  device,
  param,
  variation,
}: {
  device: Device;
  param: string;
  variation: VariationGenerator | undefined;
}) {
  const { session } = useApp();
  const project = useProject();
  const def = paramDef(device.type, param);
  const value = device.params[param];
  if (!def || value === undefined) return null;
  const set = (v: number | string): Command[] => [
    { op: 'device.update', deviceId: device.id, params: { [param]: v } },
  ];
  if (def.kind === 'enum')
    return (
      <Select
        label={def.label}
        items={def.options.map((o) => ({ id: o, label: o }))}
        value={String(value)}
        onChange={(o) => session.run(def.label, set(o))}
      />
    );
  if (syncTarget(device.type, device.params) === param) {
    const { factor, unit, precision } = def.display ?? { ...def, factor: 1 };
    const now = Number(syncedParams(device.type, device.params, project.tempo.bpm)[param]);
    return (
      <div className="param" data-param={param} data-synced>
        <span>{def.short ?? def.label}</span>
        <output title={`Set by Sync at ${project.tempo.bpm} BPM`}>
          {(now * factor).toFixed(precision)} {unit}
        </output>
      </div>
    );
  }
  const item = variation?.items.find((i) => i.deviceId === device.id && i.param === param);
  const automated = project.automation.some(
    (l) =>
      l.enabled &&
      l.points.length > 0 &&
      l.target.kind === 'device' &&
      l.target.deviceId === device.id &&
      l.target.param === param,
  );
  const vary = (on: boolean) => {
    if (!on && variation)
      return session.run('Stop varying', [
        { op: 'variation.removeItem', generatorId: variation.id, deviceId: device.id, param },
      ]);
    const range = { deviceId: device.id, param, ...rangeAround(def, Number(value)) };
    session.run(
      'Vary parameter',
      variation
        ? [{ op: 'variation.setItem', generatorId: variation.id, ...range }]
        : [
            {
              op: 'variation.add',
              trackId: device.trackId,
              seed: randomSeed(),
              items: [{ ...range, locked: false }],
            },
          ],
    );
  };
  return (
    <div className="param" data-param={param} data-automated={automated || undefined}>
      <span title={automated ? `${def.description}. Automation sets it now` : def.description}>
        {def.short ?? def.label}
      </span>
      <ParamKnob
        def={def}
        label={`${deviceDef(device.type).label} ${def.label}`}
        value={Number(value)}
        edit={set}
        testId={`${device.id}-${param}`}
      />
      <Toggle
        label={item ? `Stop varying ${def.label}` : `Vary ${def.label} in the candidates`}
        value={!!item}
        onChange={vary}
      >
        {Icons.vary}
      </Toggle>
    </div>
  );
}

export function DevicePanel({ trackId }: { trackId: string }) {
  const { session } = useApp();
  const project = useProject();
  const devices = project.devices.filter((d) => d.trackId === trackId);
  const instrument = devices.find((d) => deviceDef(d.type).role === 'instrument');
  const effects = devices.filter((d) => d !== instrument);
  const variation = project.generators.find(
    (g): g is VariationGenerator => g.type === 'variation' && g.trackId === trackId,
  );
  const [piece, setPiece] = useState<DrumPiece>('kick');
  const isInstrument = (t: DeviceType) => deviceDef(t).role === 'instrument';
  const instruments = DEVICE_TYPES.filter((t) => isInstrument(t) && t !== instrument?.type);
  const addEffects = DEVICE_TYPES.filter((t) => !isInstrument(t));
  // replacing the instrument is rare: it must not be the first thing in the menu
  const addable = instrument ? [...addEffects, ...instruments] : [...instruments, ...addEffects];
  /** a track has one instrument: another one takes its place */
  const add = (type: DeviceType) => {
    const replaces = isInstrument(type) && instrument;
    session.run(replaces ? 'Change instrument' : 'Add device', [
      ...(replaces ? [{ op: 'device.remove' as const, deviceId: instrument.id }] : []),
      { op: 'device.add', trackId, type },
    ]);
  };
  const chain = instrument ? [instrument, ...effects] : effects;
  return (
    <div className="devices">
      {chain.map((d) => {
        const def = deviceDef(d.type);
        const index = effects.indexOf(d);
        // a kit has too many sounds to show at once: the pads choose one
        const groups =
          d.type === 'drums'
            ? def.groups.filter((_, i) => DRUM_PIECES[i]?.id === piece)
            : def.groups;
        const recorded = d.type === 'drums' && d.pads?.[piece] !== undefined;
        const move = (to: number) =>
          session.run('Move device', [{ op: 'device.move', deviceId: d.id, index: to }]);
        return (
          <section
            key={d.id}
            className="device"
            data-off={!d.enabled || undefined}
            aria-label={def.label}
            data-testid={`device-${d.id}`}
            data-kit={d.type === 'drums' ? d.id : undefined}
            data-sampler={d.type === 'sampler' ? d.id : undefined}
          >
            <header>
              <Toggle
                label={d.enabled ? `Bypass ${def.label}` : `Enable ${def.label}`}
                value={d.enabled}
                onChange={(enabled) =>
                  session.run('Device on / off', [{ op: 'device.update', deviceId: d.id, enabled }])
                }
              >
                {Icons.power}
              </Toggle>
              <h3 title={def.description}>{def.label}</h3>
              {d.type === 'sampler' && <SampleButton device={d} />}
              {def.role === 'instrument' && <SoundMenu device={d} />}
              <span className="spacer" />
              {index >= 0 && (
                <>
                  <IconButton
                    label="Move earlier"
                    variant="ghost"
                    disabled={index === 0}
                    onClick={() => move(index - 1)}
                  >
                    {Icons.left}
                  </IconButton>
                  <IconButton
                    label="Move later"
                    variant="ghost"
                    disabled={index === effects.length - 1}
                    onClick={() => move(index + 1)}
                  >
                    {Icons.right}
                  </IconButton>
                </>
              )}
              <IconButton
                label={`Remove ${def.label}`}
                variant="ghost"
                onClick={() =>
                  session.run('Remove device', [{ op: 'device.remove', deviceId: d.id }])
                }
              >
                {Icons.close}
              </IconButton>
            </header>
            <div className="device-groups">
              {d.type === 'drums' && <DrumPads device={d} piece={piece} onPiece={setPiece} />}
              {groups.map((g) => {
                const [first = ''] = g.params;
                const graph = graphOf(d, first);
                const isChoice = (id: string) => paramDef(d.type, id)?.kind === 'enum';
                const cell = (param: string) => (
                  <Param key={param} device={d} param={param} variation={variation} />
                );
                const knobs = g.params.filter((id) => !isChoice(id));
                // two rows of knobs; a group with more than four grows wider
                const columns = Math.max(2, Math.ceil(knobs.length / 2));
                return (
                  <div
                    key={g.label}
                    className="device-group"
                    data-piece={d.type === 'drums' ? piece : undefined}
                    style={{ '--columns': columns } as React.CSSProperties}
                  >
                    <div className="device-group-head">
                      {g.label && <h4>{g.label}</h4>}
                      {g.params.filter(isChoice).map(cell)}
                      {d.type === 'drums' && <PadSampleButton device={d} piece={piece} />}
                    </div>
                    {recorded ? (
                      <PadWave device={d} piece={piece} />
                    ) : graph === 'sample' ? (
                      <SampleView device={d} />
                    ) : (
                      graph && <DeviceGraph device={d} graph={graph} />
                    )}
                    <div className="params">{knobs.map(cell)}</div>
                  </div>
                );
              })}
              {d.type === 'drums' && <LayerList device={d} piece={piece} />}
              {d.type === 'sampler' && <LayerList device={d} />}
            </div>
          </section>
        );
      })}
      <Menu
        label="Add device"
        items={addable.map((t) => {
          const { label, description: title, category: section } = deviceDef(t);
          const takesPlace = section === 'Instrument' && instrument;
          return {
            id: t,
            label,
            title: takesPlace
              ? `${title}. Replaces the ${deviceDef(instrument.type).label}`
              : title,
            section,
          };
        })}
        onSelect={(type) => add(type as DeviceType)}
      >
        Add device
      </Menu>
      <Menu
        label="Add chain"
        items={CHAIN_IDS.map((id) => ({
          id,
          label: CHAINS[id].label,
          title: CHAINS[id].description,
          section: CHAINS[id].section,
        }))}
        onSelect={(id) =>
          session.run('Add chain', [{ op: 'device.addChain', trackId, chain: id as ChainId }])
        }
      >
        Add chain
      </Menu>
    </div>
  );
}
