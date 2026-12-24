import { decibels, type DeviceDef, hertz, mix, num } from '../param-def.ts';

export const DISTORTION = {
  crusher: {
    role: 'effect',
    category: 'Distortion',
    label: 'Bitcrusher',
    description: 'Fewer bits and a lower sample rate: old consoles, broken radios',
    groups: [{ label: '', params: ['bits', 'rate', 'mix'] }],
    params: {
      bits: num({
        label: 'Bits',
        description: 'Steps between silence and full level: 2 to the power of bits',
        unit: 'bit',
        min: 2,
        max: 16,
        default: 6,
        step: 1,
        snap: 1,
        precision: 0,
        integer: true,
      }),
      rate: hertz('Rate', 'Samples per second', 200, 48000, 11025),
      mix: mix(1),
    },
  },
  shaper: {
    role: 'effect',
    category: 'Distortion',
    label: 'Shaper',
    description: 'Harder than Drive: clipping, folding and rectifying',
    groups: [{ label: '', params: ['shape', 'amount', 'output', 'mix'] }],
    params: {
      shape: {
        kind: 'enum',
        label: 'Shape',
        description: 'What happens to the part beyond full level',
        options: ['clip', 'fold', 'sine', 'rectify'],
        default: 'fold',
      },
      amount: { ...decibels('Drive', 'Gain into the shape', 0, 36, 12), automatable: true },
      output: decibels('Output', 'Level after the shape', -24, 6, -9),
      mix: mix(1),
    },
  },
} as const satisfies Record<string, DeviceDef>;
