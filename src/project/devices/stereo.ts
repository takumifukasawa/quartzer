import { decibels, type DeviceDef, hertz, ratio } from '../param-def.ts';

export const STEREO = {
  widener: {
    role: 'effect',
    category: 'Stereo',
    label: 'Widener',
    description: 'Spreads a mono sound; added up to mono again it is unchanged',
    groups: [{ label: '', params: ['amount', 'lowCut'] }],
    params: {
      amount: { ...ratio('Amount', 'How far it spreads', 0.6), automatable: true },
      lowCut: {
        ...hertz('Low cut', 'What is below stays in the middle', 20, 2000, 200),
        automatable: false,
      },
    },
  },
  utility: {
    role: 'effect',
    category: 'Stereo',
    label: 'Utility',
    description: 'Level between two effects, and the width of a stereo sound',
    groups: [{ label: '', params: ['gain', 'width'] }],
    params: {
      gain: { ...decibels('Gain', '-60 dB is silence', -60, 24, 0), automatable: true },
      width: {
        ...ratio('Width', '0 is mono, 100 unchanged, 200 only wider', 1, 2),
        automatable: true,
      },
    },
  },
} as const satisfies Record<string, DeviceDef>;
