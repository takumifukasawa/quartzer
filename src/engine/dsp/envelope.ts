export type Envelope = {
  next: () => number;
  /** note off: from the level it has now down to silence */
  release: (seconds: number) => void;
  done: () => boolean;
};

/** Linear attack, exponential decay and release. Every change of level is at least 1 ms long. */
export function createEnvelope(
  sampleRate: number,
  attack: number,
  decay: number,
  sustain: number,
  /** starts at full level instead of rising to it */
  full = false,
): Envelope {
  const step = 1 / Math.max(1, Math.max(0.001, attack) * sampleRate);
  const toSustain = 0.001 ** (1 / Math.max(1, Math.max(0.001, decay) * sampleRate));
  let stage: 'attack' | 'decay' | 'release' | 'done' = full ? 'decay' : 'attack';
  let level = full ? 1 : 0;
  let from = 0;
  let left = 0;
  let length = 1;
  let curve = 1;
  let curveStep = 1;
  return {
    next: () => {
      switch (stage) {
        case 'attack':
          level += step;
          if (level >= 1) {
            level = 1;
            stage = 'decay';
          }
          break;
        case 'decay':
          level = sustain + (level - sustain) * toSustain;
          break;
        case 'release':
          // exponential fall bent so that it reaches exactly zero at the end
          curve *= curveStep;
          left -= 1;
          level = from * ((curve - 0.001) / 0.999);
          if (left <= 0) {
            level = 0;
            stage = 'done';
          }
          break;
        case 'done':
          break;
      }
      return level;
    },
    release: (seconds) => {
      if (stage === 'done') return;
      length = Math.max(1, Math.round(Math.max(0.001, seconds) * sampleRate));
      if (stage === 'release' && length >= left) return;
      from = level;
      left = length;
      curve = 1;
      curveStep = 0.001 ** (1 / length);
      stage = 'release';
    },
    done: () => stage === 'done',
  };
}
