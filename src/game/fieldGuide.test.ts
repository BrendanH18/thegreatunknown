import { expect, it } from 'vitest'
import type { Authority, Save, VoyageRecord } from '../core/contracts'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { createProgression, indexHistory, indexRecords, readHistory } from './index'

const sol = solarSystem()
const signal = new AbortController().signal
const other = 'hyg/16496'
// Isolate event semantics. The browser journey uses the live Voyage authority.
const authority: Authority = {
  mode: 'sandbox',
  seed: 42,
  generatorVersion: 1,
  homeId: 'sun',
  star: async (id) => (id === 'sun' ? sol.star : null),
  bodies: async (ids) =>
    ids.map((id) => ({
      id,
      systemId: id === other ? other : 'sun',
      landable: id === 'earth' || id === 'moon',
    })),
}

function legacy(): Save {
  return {
    version: 1,
    generatorVersion: 1,
    system: sol.star,
    ship: createShip('earth', {
      position: { x: 6800000, y: 0, z: 0 },
      velocity: { x: 0, y: 7600, z: 0 },
    }),
    time: -5,
    targetId: null,
    nodes: [],
    journal: {
      ...createProgression('sandbox', 42).journal,
      visited: ['earth', 'sun'],
      discoveries: [{ bodyId: 'moon', time: -10, first: true, name: 'Luna' }],
      data: 6,
    },
  }
}

it('keeps a legacy landed flag separate from touchdown events and cross-frame surveys', async () => {
  const save = legacy()
  save.ship.landed = true
  const history = await readHistory(save, authority, signal)
  const reader = indexHistory(history)
  save.ship.landed = false
  expect(reader).toMatchObject({ source: 'v1', sinceTdbSeconds: -5, landedAtPrefix: 'earth' })
  expect(reader.entry('earth')).toEqual({
    visit: { source: 'v1', timeTdbSeconds: null },
    surveySource: null,
    recordedArrivals: 0,
    lastArrivalTdbSeconds: null,
    firstRecordedLandingTdbSeconds: null,
  })
  expect(reader.entry('moon')).toMatchObject({ visit: null, surveySource: 'v1' })
  expect(reader.entry('Moon')).toBeNull()
  expect(indexRecords(history.record.snapshot.journal).entry('earth')?.discovery).toBeNull()
})

it('counts only arrival events and preserves earlier evidence across returns', async () => {
  const save = legacy()
  const { prefix } = (await readHistory(save, authority, signal)).record
  const input: VoyageRecord = {
    version: 2,
    prefix,
    snapshot: {
      ...save,
      time: 100,
      journal: { ...save.journal, visited: ['earth', 'sun', 'moon', other] },
    },
    events: [
      { sequence: 1, kind: 'primary', systemId: 'sun', bodyId: 'moon', time: -1 },
      { sequence: 2, kind: 'landing', systemId: 'sun', bodyId: 'moon', time: 0 },
      { sequence: 3, kind: 'arrival', systemId: other, bodyId: other, time: 1 },
      { sequence: 4, kind: 'arrival', systemId: 'sun', bodyId: 'sun', time: 30 },
      { sequence: 5, kind: 'arrival', systemId: other, bodyId: other, time: 60 },
      { sequence: 6, kind: 'arrival', systemId: 'sun', bodyId: 'sun', time: 90 },
    ],
  }
  const reader = indexHistory(await readHistory(input, authority, signal))
  expect(reader.entry('moon')).toMatchObject({
    visit: { source: 'primary', timeTdbSeconds: -1 },
    surveySource: 'v1',
    recordedArrivals: 0,
    firstRecordedLandingTdbSeconds: 0,
  })
  expect(reader.entry(other)).toMatchObject({
    visit: { source: 'arrival', timeTdbSeconds: 1 },
    recordedArrivals: 2,
    lastArrivalTdbSeconds: 60,
  })
  expect(reader.entry('sun')).toMatchObject({
    visit: { source: 'v1', timeTdbSeconds: null },
    recordedArrivals: 2,
    lastArrivalTdbSeconds: 90,
  })
  expect(Object.isFrozen(reader.entry(other))).toBe(true)
  expect(Object.isFrozen(reader.entry(other)?.visit)).toBe(true)
  const invalid = structuredClone(input)
  Object.assign(invalid.events[1]!, { bodyId: 'sun' })
  await expect(readHistory(invalid, authority, signal)).rejects.toThrow()
  expect(reader.entry('sun')?.firstRecordedLandingTdbSeconds).toBeNull()
})
