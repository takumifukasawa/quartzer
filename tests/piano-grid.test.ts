import { describe, expect, it } from 'vitest';
import { pianoGrid, rulerLabels } from '../src/editor/bottom/piano-grid.ts';

const texts = (scale: number, step: number, from: number, to: number) =>
  rulerLabels('ticks', scale, step, from, to).map((l) => l.text);

describe('piano roll grid', () => {
  it('draws the snap grid itself while its cells are wide enough', () => {
    expect(pianoGrid('ticks', 0.3, 480)).toMatchObject({ minor: 480, beat: 960, cell: '1/8' });
    expect(pianoGrid('ticks', 0.3, 160)).toMatchObject({ minor: 160, cell: '1/16 T' });
    expect(pianoGrid('seconds', 2000, 0.01)).toMatchObject({ minor: 0.01, cell: '10 ms' });
  });

  it('falls back to a coarser step and names it', () => {
    expect(pianoGrid('ticks', 0.01, 240)).toMatchObject({ minor: 960, cell: '1/4' });
    expect(pianoGrid('ticks', 0.001, 240)).toMatchObject({ beat: null, cell: '4 bars' });
  });

  it('numbers bars, then beats, then sixteenths as it gets wider', () => {
    expect(pianoGrid('ticks', 0.02, 240).labels).toBe(3840);
    expect(pianoGrid('ticks', 0.06, 240).labels).toBe(960);
    expect(pianoGrid('ticks', 0.4, 240).labels).toBe(240);
    expect(texts(0.02, 3840, 0, 7680)).toEqual(['1', '2']);
    expect(texts(0.06, 960, 0, 4800)).toEqual(['1', '1.2', '1.3', '1.4', '2']);
    expect(texts(0.4, 240, 960, 1440)).toEqual(['1.2', '1.2.2']);
  });
});
