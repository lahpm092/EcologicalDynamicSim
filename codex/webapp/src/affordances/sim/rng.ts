// Deterministic PRNG plumbing. Every random draw in the theatre flows through
// mulberry32 seeded via hashSeed — Math.random is forbidden so the same seed
// replays a byte-identical PlayRecord.

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mix integer parts into one 32-bit seed (order-sensitive murmur-style mix). */
export function hashSeed(...parts: number[]): number {
  let h = 0x9e3779b9 | 0;
  for (const part of parts) {
    const k = Math.imul((Math.trunc(part) | 0) ^ 0x85ebca6b, 0xc2b2ae35);
    h = (h ^ k) | 0;
    h = ((h << 13) | (h >>> 19)) | 0;
    h = (Math.imul(h, 5) + 0xe6546b64) | 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
