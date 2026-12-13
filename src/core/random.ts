import type { Random } from './contracts'

// MurmurHash3 fmix32. Odd multipliers and xor-shifts permute the uint32 domain.
function mix(word: number): number {
  word = Math.imul(word ^ (word >>> 16), 0x85ebca6b)
  word = Math.imul(word ^ (word >>> 13), 0xc2b2ae35)
  return (word ^ (word >>> 16)) >>> 0
}

/**
 * V1: full-period Weyl counter (add the golden-ratio increment before mixing).
 * Fork seeds are fmix32 of FNV-1a over UTF-16LE bytes with the original seed
 * XORed into the offset basis. No normalization or dependence on draw order.
 */
export function createRandom(seed: number): Random {
  if (seed >>> 0 !== seed) throw new RangeError('Expected a uint32 seed')
  const counter = new Uint32Array([seed])
  function uint32() {
    const value = (counter[0]! + 0x9e3779b9) >>> 0
    counter[0] = value
    return mix(value)
  }

  return {
    uint32,
    next: () => uint32() / 0x100000000,
    fork(key) {
      let hash = 0x811c9dc5 ^ seed
      for (let i = 0; i < key.length; i++) {
        const unit = key.charCodeAt(i)
        hash = Math.imul(hash ^ (unit & 255), 0x01000193)
        hash = Math.imul(hash ^ (unit >>> 8), 0x01000193)
      }
      return createRandom(mix(hash))
    },
  }
}
