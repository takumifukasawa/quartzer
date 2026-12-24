/**
 * Seeded random streams. A stream is named by its keys (project seed, generator, note id, ...), so
 * every event and parameter has its own and adding or removing one never shifts another.
 * The functions are part of the saved result: change them only with a new algorithmVersion.
 */
export function hashKeys(...keys: readonly (string | number)[]): number {
  let h = 0x811c9dc5;
  for (const key of keys) {
    const s = `${typeof key}:${key}|`;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Numbers in 0 <= x < 1 (mulberry32). */
export function createStream(...keys: readonly (string | number)[]): () => number {
  let state = hashKeys(...keys);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
