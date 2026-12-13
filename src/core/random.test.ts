import { expect, it } from 'vitest'
import { createRandom } from './index'

// Independent Python oracle: hashlib.blake2s, struct.pack('<I', seed),
// str.encode('utf-16-le', 'surrogatepass') and integer arithmetic mod 2**32.
it.each([
  [0, [1091243102, 3614466011, 2079738545, 3204979982, 4213144108, 3189749133]],
  [1, [1668452905, 292453677, 1487196322, 2404427699, 2615590862, 3980892449]],
  [0xffffffff, [2533304566, 2450906453, 1294928010, 3911558666, 2150401707, 1660847058]],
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
  expect(root.uint32()).toBe(2306678200)
  expect(root.fork('').uint32()).toBe(3603164853)
  expect(planet.uint32()).toBe(3085178053)
  const stars = planet.fork('stars')
  expect(Array.from({ length: 4 }, stars.uint32)).toEqual([
    454495192, 1278072651, 634739302, 1231241654,
  ])
  expect(root.fork('🪐/α').uint32()).toBe(3085178053)
  expect(planet.uint32()).toBe(1979934100)
  expect(root.uint32()).toBe(3429220161)
  expect(root.fork('🪐/α').fork('stars').uint32()).toBe(454495192)
  expect(root.fork('🪐/αstars').uint32()).not.toBe(454495192)
})

it('separates the cross-root aliases found in C101 including a shared suffix', () => {
  expect(createRandom(0).fork('1').uint32()).toBe(1337622108)
  expect(createRandom(3).fork('2').uint32()).toBe(746381344)
  expect(createRandom(0).fork('1,0,0').uint32()).toBe(2498824382)
  expect(createRandom(3).fork('2,0,0').uint32()).toBe(641714887)
})

it('preserves raw UTF-16 units and final block lengths across digest boundaries', () => {
  const root = createRandom(0)
  expect(root.fork('x'.repeat(14)).uint32()).toBe(2449502891) // 64 bytes
  expect(root.fork('x'.repeat(15)).uint32()).toBe(430173609)
  expect(root.fork('x'.repeat(46)).uint32()).toBe(3933330740) // 128 bytes
  expect(root.fork('x'.repeat(80)).fork('\ud800\0').uint32()).toBe(2564686164)
  expect(root.fork('a').uint32()).not.toBe(root.fork('a\0').uint32())
})

it('has no repeated two-word windows at short lags or after a common nested key', () => {
  const root = createRandom(0xbadcafe)
  const windows = new Set<bigint>()
  function record(a: number, b: number) {
    windows.add((BigInt(a) << 32n) | BigInt(b))
  }
  for (let i = 0; i < 200_000; i++) {
    const star = root.fork('star/' + i)
    const a = star.uint32()
    const b = star.uint32()
    const c = star.uint32()
    record(a, b)
    record(b, c)
    record(c, star.uint32())
    const child = star.fork('planet')
    record(child.uint32(), child.uint32())
  }
  expect(windows.size).toBe(800_000)
}, 15_000)

it('rejects seeds outside uint32', () => {
  for (const seed of [NaN, Infinity, -1, 0.5, 2 ** 32]) {
    expect(() => createRandom(seed)).toThrow(RangeError)
  }
})
