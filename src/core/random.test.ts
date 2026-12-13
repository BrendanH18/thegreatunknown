import { expect, it } from 'vitest'
import { createRandom } from './index'

// Independent Python integer arithmetic, reducing modulo 2**32 after products,
// indexing the counter directly and encoding keys with str.encode('utf-16-le').
it.each([
  [0, [2462723854, 1020716019, 454327756, 1275600319, 1215922603]],
  [1, [2527132011, 314344336, 2535364964, 2041432039, 1495043544]],
  [0xffffffff, [920564995, 4230986166, 697614773, 1778835764, 280495159]],
] as const)('matches golden uint32 and [0,1) samples for seed %i', (seed, expected) => {
  const a = createRandom(seed)
  const b = createRandom(seed)
  for (const word of expected) {
    expect(a.uint32()).toBe(word)
    expect(b.next()).toBe(word / 2 ** 32)
  }
})

it('derives stable independent forks including empty, Unicode and nested keys', () => {
  const root = createRandom(0xbadcafe)
  const planet = root.fork('🪐/α')
  expect(root.uint32()).toBe(425314204)
  expect(root.fork('').uint32()).toBe(2327313267)
  expect(planet.uint32()).toBe(3001256550)
  expect(planet.fork('stars').uint32()).toBe(2960636576)
  expect(root.fork('🪐/α').uint32()).toBe(3001256550)
  expect(planet.uint32()).toBe(2191786431)
  expect(root.uint32()).toBe(2673804662)
})

it('rejects seeds outside uint32', () => {
  for (const seed of [NaN, Infinity, -1, 0.5, 2 ** 32]) {
    expect(() => createRandom(seed)).toThrow(RangeError)
  }
})
