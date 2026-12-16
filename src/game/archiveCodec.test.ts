import { expect, it } from 'vitest'
import type { FlightRecord } from '../core/contracts'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { serialize } from './archiveCodec'
import { createProgression } from './index'

const header = { mode: 'sandbox', seed: 7, time: -0, revision: 8 } as const

function campaign(length: number): FlightRecord {
  const ids = Array.from({ length }, (_, i) => 'world/' + i)
  const game = createProgression(header.mode, header.seed)
  const journal = {
    ...game.journal,
    objective: 'Literal "\\u0000list" and "\\u0000"',
    sampled: ids,
    visited: ids,
    discoveries: ids.map((bodyId, i) => ({
      time: -0,
      name: '𐐀é ' + i,
      first: true,
      bodyId,
    })),
    resources: length * 2,
    data: length * 4,
  }
  game.dispose()
  return {
    version: 3,
    voyage: {
      version: 2,
      snapshot: {
        version: 1,
        generatorVersion: 1,
        time: -0,
        system: solarSystem().star,
        targetId: null,
        journal,
        ship: createShip('earth', {
          position: { x: 6800000, y: -0, z: 0 },
          velocity: { x: 1e-14, y: 7600, z: 0 },
        }),
        nodes: [],
      },
      prefix: {
        source: 'v1',
        time: -0,
        systemId: 'sun',
        landedOn: null,
        visits: length,
        discoveries: length,
        completed: false,
      },
      events: ids.map((bodyId, i) => ({
        bodyId,
        sequence: i + 1,
        systemId: 'sun',
        kind: 'landing',
        time: -0,
      })),
    },
    temperatureK: 300,
    shieldKg: 24,
  }
}

it.each([0, 1024, 1025, 2048, 2049])('matches C807 JSON bytes at %i entries', async (n) => {
  const record = campaign(n)
  const json = JSON.stringify({ header, record }, (_, v: unknown) =>
    Object.is(v, -0) ? '\0' : v,
  ).replaceAll('"\\u0000"', '-0')
  const bytes = await serialize(header, record, new AbortController().signal)
  const expected = new TextEncoder().encode(json)
  expect(bytes.length).toBe(expected.length)
  expect(bytes.every((b, i) => b === expected[i])).toBe(true)
  expect(bytes.byteLength).toBe(bytes.buffer.byteLength)
})

it('allows cancellation between capture and encoding a long list', async () => {
  const stop = new AbortController()
  const task = serialize(header, campaign(1025), stop.signal)
  stop.abort()
  await expect(task).rejects.toBe(stop.signal.reason)
})
