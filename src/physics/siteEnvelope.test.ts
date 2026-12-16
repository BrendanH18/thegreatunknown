import { expect, test } from 'vitest'
import { createPilot, createShip } from '../ship'
import { solarSystem } from '../universe/sol'
import { meshAt, poseAt, reserveSite } from './siteEnvelope'

const moon = solarSystem().bodies.find((b) => b.id === 'moon')!
const direction = { x: 1, y: 0, z: 0 }
const r = 1 / Math.sqrt(1 + 0.26 ** 2 + (32 / 60) ** 2)
const alternate = { x: r, y: -0.26 * r, z: (32 / 60) * r }
const patch = meshAt(moon, alternate)
const zero = { x: 0, y: 0, z: 0 }
function fixture() {
  const key = {
    seed: 1106,
    direction: { ...alternate },
    height: patch.height,
    epoch: 22340511,
    engineLevel: 3,
    generation: 4,
  }
  const local = {
    position: { x: 0.1, y: -0.2, z: 45 },
    velocity: { x: 0.02, y: 0, z: -5 },
    attitude: { ...zero, x: 1, w: 0 },
    angularVelocity: { ...zero },
  }
  const bridge = poseAt(moon, patch, key.epoch)
  const ship = createShip('moon', local)
  bridge.toInertial(local, ship)
  const pilot = createPilot()
  pilot.refresh(ship, key.engineLevel)
  pilot.dispose()
  const owner = { ship, time: key.epoch, generation: key.generation, engineLevel: key.engineLevel }
  const expected = { owner, ...structuredClone(owner), site: { ...bridge.origin.position } }
  return { key, local, owner, expected, bind: () => reserveSite(moon, key, local, owner, expected) }
}

test('authenticate the complete rotating shape once and isolate every array', () => {
  const { bind, key } = fixture()
  const consume = bind()
  const { metrics, patch: p } = consume(structuredClone(key), patch)
  expect(metrics.samples).toBe(16641 + 2 * 129 * 128 + 16384 + 32768)
  expect(metrics.edgeM).toBeLessThan(0.001)
  expect(metrics.rotationM).toBeLessThan(1e-6)
  expect(p.vertices.buffer).not.toBe(patch.vertices.buffer)
  expect(p.excluded.buffer).not.toBe(patch.excluded.buffer)
  expect(p.indices.buffer).not.toBe(patch.indices.buffer)
  expect(() => consume(key, patch)).toThrow(/Retired/)
})
test.each(['seed', 'epoch', 'height', 'engineLevel', 'generation', 'direction'] as const)(
  'reject mismatched %s even with the old geometry',
  (field) => {
    const { bind, key } = fixture()
    const consume = bind()
    if (field === 'direction') key.direction = direction
    else key[field]++
    expect(() => consume(key, patch)).toThrow(/Stale/)
  },
)
test.each(['vertices', 'indices', 'excluded'] as const)(
  'reject a single altered %s value outside the landing stencil',
  (field) => {
    const { bind, key } = fixture()
    const forged = structuredClone(patch)
    const i = forged[field].length - 1
    forged[field][i] = forged[field][i]! + 0.01 + (field === 'vertices' ? 0 : 1)
    expect(() => bind()(key, forged)).toThrow(/Noncoincident/)
  },
)
test.each(['position', 'velocity', 'angularVelocity', 'attitude'] as const)(
  'reject unverified local %s',
  (field) => {
    const { bind, key, local } = fixture()
    local[field].x += 0.001
    expect(() => bind()(key, patch)).toThrow(/pose|attitude/)
  },
)
test('reject a rescaled direction even if it normalizes to the same mesh', () => {
  const { key, bind } = fixture()
  key.direction = { x: alternate.x * 2, y: alternate.y * 2, z: alternate.z * 2 }
  expect(bind).toThrow(/receipt/)
})
test('reject an independently moved origin and late replacement', () => {
  const { bind, key, expected, owner } = fixture()
  expected.site.z += 0.001
  expect(() => bind()(key, patch)).toThrow(/Moving/)
  const consume = bind()
  owner.ship = structuredClone(owner.ship)
  expect(() => consume(key, patch)).toThrow(/Stale/)
})
