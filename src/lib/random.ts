// Cryptographically secure randomness (Web Crypto, available in browsers and Node 19+).

const buf = new Uint32Array(1);
const UINT32_RANGE = 0x1_0000_0000;

function nextUint32(): number {
  crypto.getRandomValues(buf);
  return buf[0];
}

/** Unbiased integer in [0, n) using rejection sampling (no modulo bias). */
export function randomInt(n: number): number {
  if (!Number.isInteger(n) || n <= 0 || n > UINT32_RANGE) {
    throw new RangeError(`randomInt: invalid n=${n}`);
  }
  const limit = UINT32_RANGE - (UINT32_RANGE % n);
  let x: number;
  do {
    x = nextUint32();
  } while (x >= limit);
  return x % n;
}

/** Uniform float in [0, 1) with 53 bits of precision. */
export function randomFloat(): number {
  const hi = nextUint32() >>> 5; // 27 bits
  const lo = nextUint32() >>> 6; // 26 bits
  return (hi * 67108864 + lo) / 9007199254740992;
}

/** Uniform float in [min, max). */
export const randomRange = (min: number, max: number) =>
  min + (max - min) * randomFloat();
