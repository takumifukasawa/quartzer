import type { BeatStyle } from '../project/beat-rules.ts';
import type { DrumPiece } from '../project/devices/drums.ts';

/** Sixteenths, a bar or more in one string. See HITS for the letters; anything else is silent. */
export type Lines = Partial<Record<DrumPiece, string>>;
export type Groove = {
  /** where the style is at home; only shown */
  bpm: number;
  swing: number;
  lines: Lines;
  /** closed hats that may be followed by a second one after a 32nd */
  rolls?: string;
};

/** Chance at a density of one half, and velocity. */
export const HITS: Readonly<Record<string, readonly [chance: number, velocity: number]>> = {
  // always there: they make the style
  X: [1, 116],
  x: [1, 90],
  '-': [1, 62],
  // more or fewer with the density
  A: [0.6, 108],
  a: [0.5, 84],
  g: [0.4, 46],
  o: [0.2, 78],
};

export const GROOVES: Record<BeatStyle, Groove> = {
  house: {
    bpm: 124,
    swing: 0,
    lines: {
      kick: 'X...X...X...X..o',
      clap: '....X.......X...',
      closedHat: 'a..ga..ga..ga..g',
      openHat: '..x...x...x...x.',
      shaker: 'g.g.g.g.g.g.g.g.',
      rim: '...o..o....o..o.',
    },
  },
  techno: {
    bpm: 132,
    swing: 0,
    lines: {
      kick: 'X...X...X...X...',
      closedHat: 'g-x-g-x-g-x-g-x-',
      clap: '....a.......A...',
      openHat: '..o...a...o...a.',
      rim: '...a..o...a..o..',
      lowTom: '.......o..o....g',
    },
  },
  breakbeat: {
    bpm: 136,
    swing: 0.1,
    lines: {
      kick: 'X.X.......XX....X.X.......A..a..',
      snare: '....X..g.g..X..g....X..g.g....X.',
      closedHat: 'x.x.x.x.x.x.x.x.x.x.x.x.x.x.....',
      openHat: '..............................a.',
      ride: 'o...o...o...o...o...o...o...o...',
    },
  },
  'boom bap': {
    bpm: 90,
    swing: 0.32,
    lines: {
      kick: 'X......a..X.....X..o...a..X....o',
      snare: '....X.......X..g....X..g....X...',
      closedHat: 'x.x.x.xgx.x.x.x.x.x.x.x.x.xgx...',
      openHat: '..............................a.',
    },
  },
  trap: {
    bpm: 140,
    swing: 0,
    lines: {
      kick: 'X.....a...A..o..X..o......A...a.',
      clap: '........X...............X.......',
      snare: '...............g.......g......o.',
      closedHat: 'x-x-x-x-x-x-x-x-x-x-x-x-x-x-x-x-',
      openHat: '..............o...............a.',
    },
    rolls: '......a....a..A.....a......A..A.',
  },
  rock: {
    bpm: 118,
    swing: 0,
    lines: {
      kick: 'X......aX.a.....',
      snare: '....X....g..X..g',
      closedHat: 'x.-.x.-.x.-.x.-.',
      openHat: '..............o.',
    },
  },
  'drum and bass': {
    bpm: 174,
    swing: 0,
    lines: {
      kick: 'X.........X.....X.a.......X.....',
      snare: '....X..g.g..X..g....X..g.g..X.g.',
      closedHat: 'x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.',
      ride: 'o...o...o...o...o...o...o...o...',
      openHat: '..............................o.',
    },
  },
  'half-time': {
    bpm: 80,
    swing: 0.1,
    lines: {
      kick: 'X.....a...o.....X..a..a.........',
      snare: '........X......g........X...g...',
      closedHat: 'x.-.x.-.x.-gx.-.x.-.x.-gx.-.x...',
      openHat: '..............................a.',
    },
  },
  'bossa nova': {
    bpm: 128,
    swing: 0,
    lines: {
      kick: 'X..-X..-X..-X..-',
      rim: 'x..x..x...x..x..',
      closedHat: 'x.-.x.-.x.-.x.-.',
      shaker: 'gggggggggggggggg',
      cowbell: 'o.......o.......',
    },
  },
};

/** The last beat, or half, of a bar with a fill. The kick and every X of the groove go on. */
export const FILLS: readonly Lines[] = [
  { snare: '-xxX' },
  { snare: 'x.xX' },
  { highTom: 'xx..', midTom: '..x.', lowTom: '...X' },
  { snare: 'x.......', highTom: '..xx....', midTom: '....xx..', lowTom: '......XX' },
  { snare: '--.-x-xX' },
  { snare: 'X..x..X.', lowTom: '.......X' },
];
