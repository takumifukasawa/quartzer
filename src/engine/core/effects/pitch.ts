import { type Movement, movement } from '../../dsp/shape.ts';
import { cycle, delayLine, type EffectDef, glides, valueOf, wholeLaps } from './shared.ts';

const pitchshift: EffectDef = {
  // two taps run along a delay line, each faded out while it jumps back
  create: (sampleRate) => {
    const to = glides();
    const lines = [delayLine(0.35, sampleRate), delayLine(0.35, sampleRate)] as const;
    const close = wholeLaps();
    let phase = 0;
    return {
      process: (l, r, at, count, read, fit) => {
        const drift = 1 - 2 ** (to('pitch', read('pitch')) / 12);
        const wet = to('mix', read('mix'));
        const wanted = Math.abs(drift) / read('grain');
        // whole grains have to fit a loop: the length of the grain gives way, not the pitch
        const jumps = wanted > 0 ? fit(wanted) : 0;
        const length = to(
          'length',
          jumps > 0 ? Math.min(0.34, Math.abs(drift) / jumps) : read('grain'),
        );
        const step = close((drift * count) / (length * sampleRate), count, fit) / count;
        const window = length * sampleRate;
        for (let i = at; i < at + count; i++) {
          const a = l[i] as number;
          const b = r[i] as number;
          lines[0].push(a);
          lines[1].push(b);
          const other = phase < 0.5 ? phase + 0.5 : phase - 0.5;
          const fade = Math.sin(Math.PI * phase) ** 2;
          const x = lines[0].tap(phase * window) * fade + lines[0].tap(other * window) * (1 - fade);
          const y = lines[1].tap(phase * window) * fade + lines[1].tap(other * window) * (1 - fade);
          phase += step;
          phase -= Math.floor(phase);
          l[i] = a + (x - a) * wet;
          r[i] = b + (y - b) * wet;
        }
      },
    };
  },
  tail: (p) => valueOf(p, 'grain') * 1.5 + 0.01,
};

/** Two chains of all-passes whose outputs are a quarter of a cycle apart (O. Niemitalo). */
const REAL = [0.6923878, 0.9360654322959, 0.988229522686, 0.9987488452737].map((a) => a * a);
const IMAGINARY = [0.4021921162426, 0.856171088242, 0.9722909545651, 0.9952884791278].map(
  (a) => a * a,
);
function allpasses(squares: readonly number[]) {
  const x1 = new Float64Array(4);
  const x2 = new Float64Array(4);
  const y1 = new Float64Array(4);
  const y2 = new Float64Array(4);
  return (input: number) => {
    let v = input;
    for (let k = 0; k < 4; k++) {
      const y = (squares[k] as number) * (v + (y2[k] as number)) - (x2[k] as number);
      x2[k] = x1[k] as number;
      x1[k] = v;
      y2[k] = y1[k] as number;
      y1[k] = y;
      v = y;
    }
    return v;
  };
}
function quadrature() {
  const real = allpasses(REAL);
  const imaginary = allpasses(IMAGINARY);
  let late = 0;
  return (x: number, cos: number, sin: number) => {
    const out = late * cos + imaginary(x) * sin;
    late = real(x);
    return out;
  };
}
const freqshift: EffectDef = {
  create: (sampleRate) => {
    const to = glides();
    const left = quadrature();
    const right = quadrature();
    const carrier = cycle(sampleRate);
    return {
      process: (l, r, at, count, read, fit) => {
        const shift = to('shift', read('shift'));
        const hz = Math.sign(shift) * fit(Math.abs(shift));
        const [from, end] = carrier.advance(hz, count, fit);
        const wet = to('mix', read('mix'));
        for (let i = 0; i < count; i++) {
          const angle = 2 * Math.PI * (from + ((end - from) * i) / count);
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const a = l[at + i] as number;
          const b = r[at + i] as number;
          l[at + i] = a + (left(a, cos, sin) - a) * wet;
          r[at + i] = b + (right(b, cos, sin) - b) * wet;
        }
      },
    };
  },
  tail: () => 0.05,
};

const ringmod: EffectDef = {
  create: (sampleRate, params) => {
    const to = glides();
    const carrier = cycle(sampleRate);
    return {
      process: (l, r, at, count, read, fit) => {
        const hz = fit(2 ** to('frequency', Math.log2(read('frequency'))));
        const [from, end] = carrier.advance(hz, count, fit);
        const wet = to('mix', read('mix'));
        const wave = params().wave as Movement;
        for (let i = 0; i < count; i++) {
          const tone = movement(wave, from + ((end - from) * i) / count);
          const gain = 1 + (tone - 1) * wet;
          l[at + i] = (l[at + i] as number) * gain;
          r[at + i] = (r[at + i] as number) * gain;
        }
      },
    };
  },
  tail: () => 0,
};

export const PITCH = { pitchshift, freqshift, ringmod };
