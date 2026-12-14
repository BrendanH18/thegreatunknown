import { expect, it } from 'vitest'
import type { Journal, Save } from '../core/contracts'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { complete } from './guide'
import { createProgression, createSaveStore } from './index'
import { items, validateSave } from './validation'

function snapshot() {
  const system = solarSystem()
  const earth = system.bodies.find((body) => body.id === 'earth')!
  const r = earth.radius + 400_000
  const ship = createShip(earth.id, {
    position: { x: r, y: 0, z: 0 },
    velocity: { x: 0, y: Math.sqrt(earth.mu / r), z: 0 },
  })
  const journal = {
    ...createProgression('sol', 0xffffffff).journal,
    discoveries: [
      { bodyId: 'earth', name: 'Café 地球', time: 0, first: true },
      { bodyId: 'moon', name: '𐐀'.repeat(48), time: 350000, first: true },
    ],
    visited: ['earth', 'moon'],
    sampled: ['earth', 'moon'],
    data: 3,
    resources: 2,
    upgrades: { engine: 1, scanner: 1, shield: 0, jump: 1 },
    cooldown: 59.5,
    objective: complete,
  } satisfies Journal
  return {
    version: 1,
    generatorVersion: 1,
    time: 700000,
    system: system.star,
    targetId: 'moon',
    ship,
    journal,
    nodes: [
      { time: 700010, prograde: 35, normal: -2, radial: 1 },
      { time: 700020, prograde: -50, normal: 3, radial: 0 },
    ],
  } satisfies Save
}

it('keeps the C207 return, normalized names and paid upgrade ledger intact', () => {
  const s = snapshot()
  validateSave(s)
  const clone = structuredClone(s)
  expect(createProgression('sol', s.journal.seed, clone.journal).journal).toEqual(s.journal)
  for (const item of items) {
    for (const level of [-1, 0.5, 4, NaN]) {
      const j = structuredClone(s.journal)
      j.upgrades[item] = level
      expect(() => validateSave({ ...s, journal: j })).toThrow()
    }
  }
  const j = s.journal
  for (const patch of [
    { data: 4 },
    { resources: 3 },
    { cooldown: 61 },
    { seed: 2 ** 32 },
    { mode: 'unknown' as const },
    { sampled: ['earth'], resources: 0 },
    { discoveries: [...j.discoveries].reverse() },
  ])
    expect(() => validateSave({ ...s, journal: { ...j, ...patch } })).toThrow()
  j.discoveries[1]!.time = s.time + 1
  expect(() => validateSave(s)).toThrow()
})

it('bounds Unicode by code points and enforces NFC and case-insensitive uniqueness', () => {
  const s = snapshot()
  for (const name of [
    '𐐀'.repeat(49),
    'Cafe\u0301',
    'CAFÉ 地球',
    ' 太陽',
    'Ice\n',
    '\ud800',
    'A\u202EB',
    '<b>',
  ]) {
    s.journal.discoveries[1]!.name = name
    expect(() => validateSave(s)).toThrow()
  }
})

it('accepts stable catalogue IDs and refuses unsafe or transient IDs throughout the record', () => {
  const s = snapshot()
  for (const id of ['hyg/71683', 'gen/1/-32768,0,32767/639', 'a'.repeat(256)]) {
    validateSave({ ...s, system: { ...s.system, id }, targetId: id })
  }
  for (const id of [
    'a'.repeat(257),
    'local/earth/2',
    'galaxy',
    'x/../y',
    '/a',
    'x//y',
    'a\u0000',
    '__proto__',
    'constructor',
  ]) {
    for (const patch of [
      { system: { ...s.system, id } },
      { ship: { ...s.ship, frameId: id } },
      { targetId: id },
      { journal: { ...s.journal, visited: [id] } },
    ])
      expect(() => validateSave({ ...s, ...patch })).toThrow()
  }
})

it('rejects singular or overflowing states, overfill, bad attitudes and missing hold targets', () => {
  const s = snapshot()
  const huge = { x: 1e200, y: 0, z: 0 }
  for (const patch of [
    { dryMass: 0 },
    { dryMass: Number.MIN_VALUE },
    { fuel: 18001 },
    { fuel: Infinity },
    { position: { x: 0, y: 0, z: 0 } },
    { position: huge },
    { velocity: huge },
    { angularVelocity: huge },
    { angularVelocity: s.ship.velocity },
    { attitude: { ...s.ship.attitude, w: 0.999 } },
    { attitude: { ...s.ship.attitude, x: NaN } },
  ])
    expect(() => validateSave({ ...s, ship: { ...s.ship, ...patch } })).toThrow()
  s.ship.hold = 'target'
  expect(() => validateSave({ ...s, targetId: null })).toThrow()
  s.ship.attitude.w = -1
  validateSave(s)
})

it('requires resolvable epochs and strictly future, ordered burns with finite squared cost', () => {
  const s = snapshot()
  const n = s.nodes[0]!
  for (const time of [s.time - 1, s.time, Infinity, NaN, 1e30]) {
    expect(() => validateSave({ ...s, nodes: [{ ...n, time }] })).toThrow()
  }
  for (const nodes of [[n, n], [...s.nodes].reverse(), [{ ...n, radial: 1e200 }]]) {
    expect(() => validateSave({ ...s, nodes })).toThrow()
  }
  expect(() => validateSave({ ...s, time: 1e30, nodes: [] })).toThrow()
})

it('rejects oversized, sparse and extended arrays before opening IndexedDB', async () => {
  const s = snapshot()
  const store = createSaveStore()
  const nodes = Array.from({ length: 1025 }, (_, i) => ({ ...s.nodes[0]!, time: s.time + 1 + i }))
  const visited = Array.from({ length: 65_537 }, (_, i) => 'hyg/' + (i + 1))
  for (const patch of [
    { nodes },
    { nodes: Object.assign([...s.nodes], { extra: true }) },
    { nodes: new Array(2) },
    { journal: { ...s.journal, visited } },
  ])
    await expect(store.save({ ...s, ...patch })).rejects.toThrow(/Invalid/)
  expect(store.stats()).toEqual({ reads: 0, writes: 0 })
  store.dispose()
})
