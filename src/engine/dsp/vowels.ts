/** the first three formants of A E I O U: frequency in Hz, level */
const VOWELS = [
  [800, 1, 1150, 0.65, 2900, 0.25],
  [400, 1, 1900, 0.45, 2600, 0.3],
  [290, 1, 2250, 0.35, 3000, 0.3],
  [450, 1, 800, 0.5, 2800, 0.12],
  [325, 1, 700, 0.3, 2700, 0.08],
] as const;

export type Formant = { hz: number; level: number };
/** Formant `i` (0..2) between two vowels; `size` moves it by semitones. */
export function formant(vowel: number, i: number, size: number): Formant {
  const at = Math.min(VOWELS.length - 1, Math.max(0, vowel));
  const a = VOWELS[Math.floor(at)] as readonly number[];
  const b = VOWELS[Math.ceil(at)] as readonly number[];
  const f = at - Math.floor(at);
  const mix = (k: number) => (a[k] as number) ** (1 - f) * (b[k] as number) ** f;
  return { hz: mix(i * 2) * 2 ** (size / 12), level: mix(i * 2 + 1) };
}
