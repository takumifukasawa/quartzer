import { type DeviceDef, mix, ratio, seconds, syncTime, tone } from '../param-def.ts';

export const SPACE = {
  pingpong: {
    role: 'effect',
    category: 'Space',
    label: 'Ping Pong',
    description: 'Echoes that jump from left to right',
    groups: [{ label: '', params: ['sync', 'time', 'feedback', 'tone', 'mix'] }],
    params: {
      sync: syncTime,
      time: seconds('Time', 'Time from one side to the other', 0.005, 2, 0.25),
      feedback: ratio('Feedback', 'Level of an echo against the one before', 0.5, 0.95),
      tone: tone('Low-pass in the feedback path', 5000),
      mix: mix(0.3, 'Dry (0) to echoes (1)'),
    },
  },
} as const satisfies Record<string, DeviceDef>;
