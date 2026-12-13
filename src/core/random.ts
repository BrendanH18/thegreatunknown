import type { Random } from './contracts'

// BLAKE2s-256 (RFC 7693, sections 2–3). Used only at stream creation.
// Word arithmetic is little-endian throughout, independent of host byte order.
const iv = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
])
const sigma = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
  [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4],
  [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
  [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13],
  [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
  [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11],
  [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
  [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5],
  [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0],
] as const

function rotateLeft(x: number, n: number): number {
  return (x << n) | (x >>> (32 - n))
}

function mix(v: Uint32Array, a: number, b: number, c: number, d: number, x: number, y: number) {
  v[a] = v[a]! + v[b]! + x
  v[d] = rotateLeft(v[d]! ^ v[a]!, 16)
  v[c] = v[c]! + v[d]!
  v[b] = rotateLeft(v[b]! ^ v[c]!, 20)
  v[a] = v[a]! + v[b]! + y
  v[d] = rotateLeft(v[d]! ^ v[a]!, 24)
  v[c] = v[c]! + v[d]!
  v[b] = rotateLeft(v[b]! ^ v[c]!, 25)
}

// ROOT || uint32LE(seed), or FORK || 32-byte parent digest || UTF-16LE(key).
// Fixed-width prefixes separate roots, siblings and nested paths. The byte
// count distinguishes trailing NULs from zero padding in the final block.
function identity(parent: number | Uint32Array, key = ''): Uint32Array {
  const bytes = typeof parent === 'number' ? 8 : 36 + key.length * 2
  const message = new Uint32Array(Math.ceil(bytes / 64) * 16)
  if (typeof parent === 'number') {
    message[0] = 0x544f4f52
    message[1] = parent
  } else {
    message[0] = 0x4b524f46
    message.set(parent, 1)
    for (let i = 0; i < key.length; i += 2) {
      const high = i + 1 < key.length ? key.charCodeAt(i + 1) : 0
      message[9 + i / 2] = key.charCodeAt(i) | (high << 16)
    }
  }

  const h = iv.slice()
  h[0] = h[0]! ^ 0x01010020 // sequential mode, unkeyed, 32 output bytes
  const v = new Uint32Array(16)
  for (let offset = 0; offset < message.length; offset += 16) {
    const end = Math.min(bytes, (offset + 16) * 4)
    v.set(h)
    v.set(iv, 8)
    v[12] = v[12]! ^ end
    v[13] = v[13]! ^ Math.floor(end / 2 ** 32)
    if (end === bytes) v[14] = ~v[14]!
    for (const s of sigma) {
      mix(v, 0, 4, 8, 12, message[offset + s[0]]!, message[offset + s[1]]!)
      mix(v, 1, 5, 9, 13, message[offset + s[2]]!, message[offset + s[3]]!)
      mix(v, 2, 6, 10, 14, message[offset + s[4]]!, message[offset + s[5]]!)
      mix(v, 3, 7, 11, 15, message[offset + s[6]]!, message[offset + s[7]]!)
      mix(v, 0, 5, 10, 15, message[offset + s[8]]!, message[offset + s[9]]!)
      mix(v, 1, 6, 11, 12, message[offset + s[10]]!, message[offset + s[11]]!)
      mix(v, 2, 7, 8, 13, message[offset + s[12]]!, message[offset + s[13]]!)
      mix(v, 3, 4, 9, 14, message[offset + s[14]]!, message[offset + s[15]]!)
    }
    for (let i = 0; i < 8; i++) h[i] = h[i]! ^ v[i]! ^ v[i + 8]!
  }
  return h
}

function stream(id: Uint32Array): Random {
  // xoshiro128** 1.1, seeded from the first four digest words. Exclude
  // its absorbing zero state without changing the identity used for forks.
  const state = id.slice(0, 4)
  if (!(state[0]! | state[1]! | state[2]! | state[3]!)) state[0] = 1
  function uint32(): number {
    const a = state[0]!,
      b = state[1]!,
      c = state[2]!,
      d = state[3]!
    const word = Math.imul(rotateLeft(Math.imul(b, 5), 7), 9)
    state[0] = a ^ b ^ d
    state[1] = a ^ b ^ c
    state[2] = a ^ c ^ (b << 9)
    state[3] = rotateLeft(b ^ d, 11)
    return word >>> 0
  }

  return {
    uint32,
    next: () => uint32() / 2 ** 32,
    fork: (key) => stream(identity(id, key)),
  }
}

export function createRandom(seed: number): Random {
  if (seed >>> 0 !== seed) throw new RangeError('Expected a uint32 seed')
  return stream(identity(seed))
}
