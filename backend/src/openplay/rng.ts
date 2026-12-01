// OpenPlay RNG — every outcome comes from node:crypto. No Math.random anywhere.
import crypto from 'node:crypto';

/** Integer source used by every game engine: uniform in [0, max). Production = crypto; RTP sims may pass a fast PRNG. */
export type Rng = (max: number) => number;

/** Uniform integer in [0, max). Unbiased (crypto.randomInt uses rejection sampling). */
export const randInt = (max: number): number => crypto.randomInt(max);

/** Uniform float in [0, 1) with 52 bits of entropy. */
export function randFloat(): number {
  const b = crypto.randomBytes(7);
  // 52 bits: 6 full bytes + top 4 bits of the 7th
  const hi = b.readUIntBE(0, 6); // 48 bits
  const lo = b[6] >> 4;          // 4 bits
  return (hi * 16 + lo) / 2 ** 52;
}

/** In-place Fisher–Yates shuffle using crypto ints. */
export function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** k distinct values from [0, n). */
export function pickDistinct(n: number, k: number): number[] {
  return shuffle(Array.from({ length: n }, (_, i) => i)).slice(0, k);
}

/** Pick an index by integer weights. */
export function weightedIndex(weights: readonly number[]): number {
  const total = weights.reduce((a, w) => a + w, 0);
  let r = randInt(total);
  for (let i = 0; i < weights.length; i++) { if (r < weights[i]) return i; r -= weights[i]; }
  return weights.length - 1;
}

// ---- Provably fair (commit / reveal) ----

export const newServerSeed = () => crypto.randomBytes(32).toString('hex');
export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

/** Deterministic float in [0,1) from HMAC-SHA256(serverSeed, message). 52-bit. */
export function hmacFloat(serverSeed: string, message: string): number {
  const h = crypto.createHmac('sha256', serverSeed).update(message).digest();
  const hi = h.readUIntBE(0, 6);
  const lo = h[6] >> 4;
  return (hi * 16 + lo) / 2 ** 52;
}

export const newId = (prefix: string) => `${prefix}_${crypto.randomBytes(9).toString('base64url')}`;
