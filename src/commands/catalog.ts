import { z } from 'zod';
import { DEVICES, MASTER_GAIN, TEMPO_BPM, TRACK_PARAMS } from '../project/params.ts';
import { zProject } from '../project/schema.ts';
import { PPQ } from '../project/time.ts';
import { COMMANDS, zEditBatch } from './batch.ts';
import { CHAINS } from './chains.ts';
import { SYNTH_PRESETS } from './synth-presets.ts';

const toSchema = (schema: z.ZodType) => {
  const { $schema: _, ...rest } = z.toJSONSchema(schema, { io: 'input' });
  return rest;
};

/** What an agent needs to write an edit file: commands, argument types, units and ranges. */
export function commandCatalog(only?: string) {
  const entries = Object.entries(COMMANDS).filter(([op]) => !only || op.startsWith(only));
  return {
    ppq: PPQ,
    batch: toSchema(zEditBatch),
    commands: entries.map(([op, def]) => ({
      op,
      description: def.description,
      args: toSchema(def.args),
    })),
    devices: DEVICES,
    chains: CHAINS,
    synthPresets: SYNTH_PRESETS,
    track: TRACK_PARAMS,
    master: MASTER_GAIN,
    tempo: TEMPO_BPM,
  };
}

export const projectJsonSchema = () => toSchema(zProject);
