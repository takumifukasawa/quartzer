import { type DeviceDef, hertz, mix, num, rate, ratio, syncRate } from '../param-def.ts';

const depth = (description: string, def: number) => ({
  ...ratio('Depth', description, def),
  automatable: true,
});
const feedback = (min: number, max: number, def: number) =>
  num({
    label: 'Feedback',
    description: 'Share fed back; more is sharper',
    unit: '',
    min,
    max,
    default: def,
    display: { factor: 100, unit: '%', precision: 0 },
  });

export const MODULATION = {
  chorus: {
    role: 'effect',
    category: 'Modulation',
    label: 'Chorus',
    description: 'Several slightly detuned copies: wide and soft',
    groups: [{ label: '', params: ['rate', 'depth', 'mix'] }],
    params: {
      rate: rate(0.05, 8, 0.6),
      depth: depth('How far the copies move', 0.5),
      mix: mix(0.5),
    },
  },
  flanger: {
    role: 'effect',
    category: 'Modulation',
    label: 'Flanger',
    description: 'A very short moving delay: jets, lasers, metal sweeps',
    groups: [{ label: '', params: ['sync', 'rate', 'depth', 'feedback', 'mix'] }],
    params: {
      sync: syncRate,
      rate: rate(0.02, 10, 0.3),
      depth: depth('How far the delay moves', 0.7),
      feedback: feedback(-0.95, 0.95, 0.6),
      mix: mix(0.5),
    },
  },
  phaser: {
    role: 'effect',
    category: 'Modulation',
    label: 'Phaser',
    description: 'Moving notches: softer than a flanger',
    groups: [{ label: '', params: ['sync', 'rate', 'depth', 'frequency', 'feedback', 'mix'] }],
    params: {
      sync: syncRate,
      rate: rate(0.02, 10, 0.4),
      depth: depth('How far the notches move', 0.6),
      frequency: hertz('Centre', 'Middle of the movement', 100, 8000, 900),
      feedback: feedback(0, 0.9, 0.4),
      mix: mix(0.5),
    },
  },
  tremolo: {
    role: 'effect',
    category: 'Modulation',
    label: 'Tremolo / Pan',
    description: 'Moves the level up and down, or the sound from side to side',
    groups: [{ label: '', params: ['shape', 'sync', 'rate', 'depth', 'offset'] }],
    params: {
      shape: {
        kind: 'enum',
        label: 'Shape',
        description: 'Course of the movement',
        options: ['sine', 'triangle', 'square'],
        default: 'sine',
      },
      sync: syncRate,
      rate: rate(0.05, 40, 5),
      depth: depth('How far the level falls', 0.6),
      offset: num({
        label: 'Offset',
        description: 'Right side behind the left: 0 is tremolo, 180 moves from side to side',
        unit: '°',
        min: 0,
        max: 180,
        default: 0,
        step: 1,
        snap: 45,
        precision: 0,
      }),
    },
  },
  vibrato: {
    role: 'effect',
    category: 'Modulation',
    label: 'Vibrato',
    description: 'Moves the pitch up and down: alarms, wobble, worn tape',
    groups: [{ label: '', params: ['rate', 'depth'] }],
    params: {
      rate: rate(0.5, 20, 5),
      depth: {
        ...num({
          label: 'Depth',
          description: 'Highest distance from the pitch',
          unit: 'st',
          min: 0,
          max: 2,
          default: 0.3,
        }),
        automatable: true,
      },
    },
  },
} as const satisfies Record<string, DeviceDef>;
