import { z } from 'zod';

export const BEAT_STYLES = [
  'house',
  'techno',
  'breakbeat',
  'boom bap',
  'trap',
  'rock',
  'drum and bass',
  'half-time',
  'bossa nova',
] as const;
export type BeatStyle = (typeof BEAT_STYLES)[number];

const share = () => z.number().min(0).max(1);

/** The rule that writes a drum rhythm; `src/procedural/beat.ts` reads it. */
export const beatRules = {
  style: z.enum(BEAT_STYLES).describe('The rhythm to start from'),
  density: share().describe('Chance of the notes that are not always there'),
  change: share().describe('How far each bar may differ from the first, 0 repeats it'),
  fillEvery: z
    .number()
    .int()
    .min(0)
    .max(16)
    .describe('A fill at the end of every n-th bar and a crash after it, 0 is off')
    .meta({ unit: 'bars' }),
  swing: z.number().min(0).max(0.75).describe('Delay of every second sixteenth, as its share'),
  silenced: z
    .array(z.string().max(64))
    .max(20000)
    .describe('Ids of generated notes that stay silent (deleted by hand)'),
};
