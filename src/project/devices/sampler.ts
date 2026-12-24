import { decibels, type DeviceDef, num, ratio, seconds } from '../param-def.ts';

const place = (label: string, description: string, def: number) => ({
  ...ratio(label, description, def),
  step: 0.0001,
  snap: 0.01,
  precision: 5,
  display: { factor: 100, unit: '%', precision: 2 },
});

export const SAMPLER = {
  sampler: {
    role: 'instrument',
    category: 'Instrument',
    label: 'Sampler',
    description: 'Plays a recorded sound (a WAV file in the project) at the pitch of each note',
    groups: [
      {
        label: 'Sample',
        params: [
          'mode',
          'direction',
          'start',
          'end',
          'loopStart',
          'loopFade',
          'root',
          'tune',
          'level',
        ],
      },
      { label: 'Amp', params: ['attack', 'decay', 'sustain', 'release'] },
    ],
    params: {
      mode: {
        kind: 'enum',
        label: 'Mode',
        description:
          'one-shot plays to its end however short the note is, gate stops with the note, loop repeats from Loop start to End while the note is held',
        options: ['one-shot', 'gate', 'loop'],
        default: 'one-shot',
      },
      direction: {
        kind: 'enum',
        label: 'Direction',
        description: 'Plays the part between Start and End forward or backward',
        options: ['forward', 'reverse'],
        default: 'forward',
      },
      start: place('Start', 'Where in the file the sound starts', 0),
      end: place('End', 'Where in the file it ends; at or before Start there is no sound', 1),
      loopStart: {
        ...place('Loop start', 'Where the loop mode jumps back to; not before Start', 0),
        short: 'Loop',
      },
      loopFade: {
        ...num({
          label: 'Loop fade',
          short: 'Fade',
          description:
            'Blends the end of each round into the sound before Loop start, against a click; it can be no longer than that sound or the loop',
          unit: 's',
          min: 0,
          max: 1,
          default: 0,
          step: 0.001,
          snap: 0.01,
          precision: 4,
          display: { factor: 1000, unit: 'ms', precision: 0 },
        }),
      },
      root: num({
        label: 'Root key',
        short: 'Root',
        description: 'The key on which the file sounds at its own pitch (60 is C4)',
        unit: '',
        min: 0,
        max: 127,
        default: 60,
        step: 1,
        snap: 12,
        precision: 0,
        integer: true,
      }),
      tune: {
        ...num({
          label: 'Tune',
          description: 'Shift in semitones; higher is also faster',
          unit: 'st',
          min: -24,
          max: 24,
          default: 0,
          step: 0.01,
          snap: 1,
        }),
        automatable: true,
      },
      level: {
        ...decibels('Level', 'At 0 dB and velocity 127 the file sounds as it is', -36, 12, 0),
        automatable: true,
      },
      attack: seconds(
        'Attack',
        'Time to full level; at 1 ms a file played from its beginning is not faded in at all',
        0.001,
        5,
        0.001,
      ),
      decay: seconds('Decay', 'Fall to the sustain level', 0.001, 10, 0.2),
      sustain: ratio('Sustain', 'Level while the note is held', 1),
      release: seconds('Release', 'Fade after the note ends (gate and loop)', 0.001, 10, 0.01),
    },
  },
} as const satisfies Record<string, DeviceDef>;
