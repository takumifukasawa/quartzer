import { decibels, type DeviceDef, mix, num, seconds } from '../param-def.ts';

export const DYNAMICS = {
  compressor: {
    role: 'effect',
    category: 'Dynamics',
    label: 'Compressor',
    description: 'Turns down what is louder than the threshold: denser, more even',
    groups: [{ label: '', params: ['threshold', 'ratio', 'attack', 'release', 'makeup', 'mix'] }],
    params: {
      threshold: decibels('Threshold', 'Level where it starts to turn down', -60, 0, -20),
      ratio: num({
        label: 'Ratio',
        description: 'dB in for 1 dB out above the threshold',
        unit: ':1',
        min: 1,
        max: 20,
        default: 4,
        step: 0.1,
        snap: 1,
        precision: 1,
        scale: 'log',
      }),
      attack: seconds('Attack', 'Time to turn down; longer keeps the hit', 0.0001, 0.2, 0.01),
      release: seconds('Release', 'Time to come back', 0.01, 2, 0.12),
      makeup: decibels('Makeup', 'Level after the compression', 0, 24, 3),
      mix: mix(1, 'Dry (0) to compressed (1); in between is parallel compression'),
    },
  },
  limiter: {
    role: 'effect',
    category: 'Dynamics',
    label: 'Limiter',
    description: 'Makes louder, and never lets a sample over the ceiling',
    groups: [{ label: '', params: ['gain', 'ceiling', 'release'] }],
    params: {
      gain: decibels('Gain', 'Level into the limiter', 0, 24, 0),
      ceiling: decibels('Ceiling', 'Highest level that leaves', -24, 0, -1),
      release: seconds('Release', 'Time to come back', 0.005, 1, 0.08),
    },
  },
  gate: {
    role: 'effect',
    category: 'Dynamics',
    label: 'Gate',
    description: 'Silences what is quieter than the threshold: tight tails, chopped rooms',
    groups: [{ label: '', params: ['threshold', 'attack', 'hold', 'release'] }],
    params: {
      threshold: decibels('Threshold', 'Level that opens it', -60, 0, -36),
      attack: seconds('Attack', 'Time to open', 0.0001, 0.1, 0.001),
      hold: seconds('Hold', 'Stays open this long after the sound fell', 0.001, 1, 0.03),
      release: seconds('Release', 'Time to close', 0.005, 2, 0.06),
    },
  },
  transient: {
    role: 'effect',
    category: 'Dynamics',
    label: 'Transient',
    description: 'Shapes the hit and its body, whatever the level: punchier or softer impacts',
    groups: [{ label: '', params: ['attack', 'sustain', 'output'] }],
    params: {
      attack: decibels('Attack', 'Level of the first moment', -24, 24, 6),
      sustain: decibels('Sustain', 'Level of what follows', -24, 24, 0),
      output: decibels('Output', 'Level after the shaping', -24, 6, 0),
    },
  },
} as const satisfies Record<string, DeviceDef>;
