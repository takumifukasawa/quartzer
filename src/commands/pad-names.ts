import type { DrumPiece } from '../project/devices/drums.ts';

/** what people call these sounds in file names; the first that fits counts */
const WORDS: readonly [RegExp, DrumPiece][] = [
  [/open.?(hi.?)?hat|(hat|\bhh).?open|\bo(hh?|h)\b|hho\b/, 'openHat'],
  [/hat|\bc?hh?\b|hhc\b/, 'closedHat'],
  [/kick|bass.?drum|\bbd\b|\bkik\b/, 'kick'],
  [/rim|side.?stick|cross.?stick|\brs\b/, 'rim'],
  [/snare|\bsd\b|\bsn\b/, 'snare'],
  [/clap|\bcp\b/, 'clap'],
  [/(low|floor|lo).?tom|tom.?(low|lo|l|3)\b|\blt\b/, 'lowTom'],
  [/(high|hi).?tom|tom.?(high|hi|h|1)\b|\bht\b/, 'highTom'],
  [/tom|\bmt\b/, 'midTom'],
  [/crash|splash|china|\bcr\b/, 'crash'],
  [/ride|\brd\b/, 'ride'],
  [/cow.?bell|\bcb\b/, 'cowbell'],
  [/shaker|tamb|maraca|\bsh\b/, 'shaker'],
];

/** The pad a file is probably meant for, by its name. */
export function pieceOfFile(name: string): DrumPiece | undefined {
  const words = name
    .replace(/\.[^.]*$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+|(?<=[a-z])(?=\d)/g, ' ');
  return WORDS.find(([pattern]) => pattern.test(words))?.[1];
}
