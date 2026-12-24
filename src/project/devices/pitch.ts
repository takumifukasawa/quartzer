import { type DeviceDef, hertz, mix, num, seconds } from '../param-def.ts';

export const PITCH = {
  pitchshift: {
    role: 'effect',
    category: 'Pitch',
    label: 'Pitch Shifter',
    description: 'Changes the pitch and keeps the length: monsters, chipmunks, octaves',
    groups: [{ label: '', params: ['pitch', 'grain', 'mix'] }],
    params: {
      pitch: {
        ...num({
          label: 'Pitch',
          description: 'Distance from the original',
          unit: 'st',
          min: -24,
          max: 24,
          default: -12,
          step: 0.1,
          snap: 1,
          precision: 1,
        }),
        automatable: true,
      },
      grain: seconds('Grain', 'Longer is smoother, shorter keeps hits together', 0.01, 0.2, 0.06),
      mix: mix(1),
    },
  },
  freqshift: {
    role: 'effect',
    category: 'Pitch',
    label: 'Freq Shifter',
    description: 'Moves every partial by the same Hz: out of tune, alien, metallic',
    groups: [{ label: '', params: ['shift', 'mix'] }],
    params: {
      shift: {
        ...num({
          label: 'Shift',
          description: 'Added to every frequency; whole cycles fit a loop that plays',
          unit: 'Hz',
          min: -2000,
          max: 2000,
          default: 120,
          step: 1,
          snap: 100,
          precision: 1,
        }),
        automatable: true,
      },
      mix: mix(1),
    },
  },
  ringmod: {
    role: 'effect',
    category: 'Pitch',
    label: 'Ring Mod',
    description: 'Multiplies the sound by a tone: robots, bells, sci-fi',
    groups: [{ label: '', params: ['wave', 'frequency', 'mix'] }],
    params: {
      wave: {
        kind: 'enum',
        label: 'Wave',
        description: 'The tone it is multiplied by',
        options: ['sine', 'triangle', 'square'],
        default: 'sine',
      },
      frequency: hertz('Frequency', 'Pitch of the tone', 1, 8000, 220),
      mix: mix(1),
    },
  },
} as const satisfies Record<string, DeviceDef>;
