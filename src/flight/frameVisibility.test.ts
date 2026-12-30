import { expect, it } from 'vitest'
import type { GravitySource } from '../core/contracts'
import { sample } from '../render/precision/route'
import { frameBlocker } from './frameVisibility'

// The whole system has a large galactic offset. All distances below are
// metres from the ship in the primary's frame, looking along +X.
const { flight } = sample(400_000).session
const { primary } = flight
const position = { x: primary.body.radius + flight.altitude, y: 0, z: 0 }
const ship = { ...flight.ship, frameId: primary.frame.id, position }
function source(id: string, along: number, side: number, radius: number): GravitySource {
  return {
    body: { ...primary.body, id, name: id, kind: 'gas', radius, parentId: primary.body.id },
    frame: {
      id,
      parent: primary.frame,
      position: { x: position.x + along, y: side, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
    },
    soi: 0,
  }
}

const target = source('target', 1_000_000, 0, 100_000)
function blocker(...others: GravitySource[]) {
  return frameBlocker({ ...flight, ship, target, sources: [primary, target, ...others] })
}

it('reports the nearest full obstruction even when it is not the primary', () => {
  const near = source('near', 250_000, 10_000, 40_000)
  const far = source('far', 600_000, -5000, 80_000)
  expect(blocker(far, near)).toBe(near.body)
  expect(blocker(near, far)).toBe(near.body)
})

it.each([
  ['a smaller disc crossing the centre', 500_000, 0, 30_000],
  ['a partially exposed target with its centre hidden', 500_000, 20_000, 60_000],
  ['a limb within the range of the camera offset', 500_000, 0, 50_010],
  ['an invalid observer inside a body', 10_000, 0, 90_000],
  ['a body behind the ship', -500_000, 0, 100_000],
  ['a larger body beyond the target', 2_000_000, 0, 400_000],
] as const)('does not announce %s as a full obstruction', (_, along, side, radius) => {
  expect(blocker(source('other', along, side, radius))).toBeNull()
})

it('does not count rings as solid ground or call a visible ring system hidden', () => {
  const small = source('small', 500_000, 0, 30_000)
  const rings = [110_000, 200_000] as const
  expect(blocker({ ...small, body: { ...small.body, rings } })).toBeNull()
  const large = source('large', 500_000, 0, 80_000)
  const ringed = { ...target, body: { ...target.body, rings } }
  expect(
    frameBlocker({ ...flight, ship, target: ringed, sources: [primary, ringed, large] }),
  ).toBeNull()
})
