import { expect, it } from 'vitest'
import { encodeOriginal, preserved, reviewLimit } from './archiveRecovery'

it('encodes exact JSON including signed zeros, lone surrogates, ordered keys and own __proto__', () => {
  const value = JSON.parse('{"__proto__":[0,-0,null,true], "s":"\\ud800", "q":"𐐀"}')
  const bytes = encodeOriginal(value)
  expect(JSON.parse(new TextDecoder().decode(bytes))).toStrictEqual(value)
  expect(encodeOriginal({ ...value, s: '�' })).not.toEqual(bytes)
  expect(encodeOriginal({ ...value, ['__proto__']: [0, 0, null, true] })).not.toEqual(bytes)
  expect(encodeOriginal({ q: value.q, ...value })).not.toEqual(bytes)
})

it('distinguishes binary payloads, digests, field order and replacement text', () => {
  const bytes = new Uint8Array([0xff, 0x0a, 0, 0xfe])
  const digest = 'bad\ntext'
  const data = encodeOriginal({ bytes, digest })
  expect(data[0]).toBe(255)
  expect(data.slice(-4)).toEqual(bytes)
  expect(encodeOriginal({ digest, bytes })).not.toEqual(data)
  expect(encodeOriginal({ bytes, digest: 'bad' })).not.toEqual(data)
  expect(encodeOriginal({ bytes: new Uint8Array([254, 10, 0, 254]), digest })).not.toEqual(data)
  expect(encodeOriginal(new TextDecoder().decode(data))).not.toEqual(data)
})

it('leaves ambiguous clones and over-budget structures alone', () => {
  const shared: unknown[] = []
  const cycle: unknown[] = []
  cycle.push(cycle)
  let nested: unknown = null
  for (let i = 0; i < 33; i++) nested = [nested]
  for (const bad of [
    { bytes: new Uint8Array(reviewLimit), digest: 'x' },
    { bytes: new Uint8Array(2).subarray(1), digest: 'x' },
    {
      bytes: new Uint8Array(Reflect.construct(ArrayBuffer, [2, { maxByteLength: 8 }])),
      digest: 'x',
    },
    cycle,
    nested,
    [shared, shared],
    [NaN],
    undefined,
    1n,
    Infinity,
    new Date(),
    new Map(),
    new Uint8Array(),
    new Array(4),
    Object.assign([1], { extra: 1 }),
    new Array(65536).fill(null),
    'a'.repeat(1048577),
  ])
    expect(() => encodeOriginal(bad)).toThrow(/safely/)
  expect(() => preserved('sol', 'a'.repeat(64) + '\n')).toThrow()
})
