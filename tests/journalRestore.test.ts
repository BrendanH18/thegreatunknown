import { expect, it } from 'vitest'
import type { VoyageRecord } from '../src/core/contracts'
import { telemetry, zeroControls } from '../src/flight/telemetry'
import { createEventLog, createProgression } from '../src/game'
import { journalLimit as limit } from '../src/game/validation'
import { createEphemeris } from '../src/physics'
import { createShip } from '../src/ship'
import { solarSystem } from '../src/universe'

it('lets a landed flight restored one row short of a full log finish its last scan', () => {
  const sol = solarSystem()
  const tree = createEphemeris(sol)
  const earth = tree.sources.find((s) => s.body.id === 'earth')!.body
  const r = earth.radius + 400000
  const ship = createShip('earth', {
    position: { x: r, y: 0, z: 0 },
    velocity: { x: 0, y: Math.sqrt(earth.mu / r), z: 0 },
  })
  ship.landed = true
  const nav = {
    controls: zeroControls(),
    target: 'earth',
    warp: 1,
    paused: false,
    rails: false,
    nodes: [],
    trajectory: null,
  }
  const settled = { ...telemetry(tree, nav, ship).read(ship, limit + 1), ship }
  const star = 'hyg/16496'
  const journal = {
    ...createProgression('sol', 42).journal,
    visited: ['sun', star, 'earth'],
  }
  const at = (i: number) => (i % 2 ? star : 'sun')
  const rows = limit - 1
  const record: VoyageRecord = {
    version: 2,
    snapshot: {
      version: 1,
      generatorVersion: 1,
      system: sol.star,
      ship,
      time: settled.time,
      targetId: 'earth',
      nodes: [],
      journal,
    },
    prefix: {
      source: 'v1',
      time: 0,
      systemId: 'sun',
      visits: 3,
      discoveries: 0,
      landedOn: null,
      completed: false,
    },
    events: Array.from({ length: rows }, (_, i) =>
      i === rows - 1
        ? { sequence: i + 1, time: i + 1, kind: 'landing', systemId: 'sun', bodyId: 'earth' }
        : { sequence: i + 1, time: i + 1, kind: 'arrival', systemId: at(i + 1), bodyId: at(i + 1) },
    ),
  }
  const game = createProgression('sol', 42, journal)
  const log = createEventLog(record)
  function step(seconds: number) {
    game.advance(settled, seconds)
    log.observe('sun', settled, game.journal)
  }
  step(0)
  expect(game.act({ type: 'scan' }, settled)).toMatchObject({ accepted: true })
  step(4)
  step(0)
  expect(game.journal.discoveries.map((d) => d.bodyId)).toEqual(['earth'])
  expect(log.snapshot({ ...record.snapshot, journal: game.journal }).events).toHaveLength(limit)
})
