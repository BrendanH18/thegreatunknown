import { expect, it } from 'vitest'
import type { Situation } from '../core/contracts'
import { createRandom } from '../core/random'
import { createEphemeris } from '../physics'
import { kepler } from '../physics/kepler'
import { norm, sub, vec } from '../physics/vectors'
import { createPilot, createShip } from '../ship'
import { burnVector } from '../ship/burn'
import { createBurnGuidance } from '../ship/guidance'
import { solarSystem } from '../universe'
import { approach, brisk, burnNode, ignitionOf, lead, towards, type Notice } from './legs'

const tree = createEphemeris(solarSystem())
const mu = tree.sources.find(({ body }) => body.id === 'earth')!.body.mu
const now = 21_074_220

function situation(): Situation {
  const ship = createShip('earth', {
    position: vec(7e6, 1e5),
    velocity: vec(-900, 7600, 2100),
  })
  return { time: now, ship, level: 0, nodes: [], tree, terrain: null }
}

it('expresses an inertial burn so that burnVector returns it exactly', () => {
  const random = createRandom(3)
  const any = (scale: number) =>
    vec(scale * (random.next() - 0.5), scale * (random.next() - 0.5), scale * (random.next() - 0.5))
  for (let i = 0; i < 300; i++) {
    const before = { position: any(1e8), velocity: any(2e4) }
    const deltaV = any(10 ** (4 * random.next() - 1))
    const node = burnNode(i, deltaV, before)
    expect(node.time).toBe(i)
    expect(norm(sub(burnVector(node, before), deltaV)) / norm(deltaV)).toBeLessThan(1e-12)
  }
  const { prograde, normal, radial } = burnNode(0, vec(0, 5), {
    position: vec(7e6),
    velocity: vec(0, 7e3),
  })
  expect([prograde, normal, radial]).toEqual([5, 0, 0])
})

const notices: [string, Notice | undefined, Notice][] = [
  ['the usual', undefined, { lead, approach }],
  ['a brisk', brisk, brisk],
]

it.each(notices)(
  'coasts towards a distant burn with %s notice, hands over a near one and refuses a late one',
  (_, notice, { lead, approach }) => {
    const s = situation()
    const push = vec(10, 900, -40)
    const centre = now - ignitionOf(s, now, norm(push)).ignition
    const at = (wait: number) => towards(s, 'Raise orbit', now + wait + centre, push, notice)
    const far = at(5000)
    expect(far).toMatchObject({ kind: 'coast', label: 'Raise orbit' })
    if (far.kind !== 'coast') throw new Error('Expected a coast')
    expect(far.until).toBeCloseTo(now + 5000 - approach, 5)
    expect(at(2 * approach + 1).kind).toBe('coast')
    expect(at(lead - 1)).toEqual({ kind: 'stop', reason: 'Too late to align for Raise orbit' })
    // Asked again at the end of any coast, the same burn is always near enough.
    for (const wait of [2 * approach - 1, approach, lead + 1]) {
      const leg = at(wait)
      if (leg.kind !== 'burn') throw new Error('Expected a burn')
      expect(leg.limit).toBe(1)
      expect(leg.node.time).toBeCloseTo(now + wait + centre, 6)
      const expected = kepler(s.ship, mu, leg.node.time - now)
      expect(norm(sub(leg.before.position, expected.position))).toBe(0)
      expect(norm(sub(burnVector(leg.node, leg.before), push))).toBeLessThan(1e-9)
    }
  },
)

it.each(notices)(
  'leaves %s notice for the real ship to turn right around',
  (_, notice, { lead }) => {
    const s = situation()
    const ship = structuredClone(s.ship) as ReturnType<typeof createShip>
    // A full tank turns slowest. The nose starts along -Z. Ask for a burn along
    // +Z with the shortest notice.
    expect(ship.fuel).toBe(18_000)
    const push = vec(0, 0, 200)
    const centre = now - ignitionOf(s, now, 200).ignition
    const leg = towards(s, 'Plane change', now + lead + centre + 1e-6, push, notice)
    if (leg.kind !== 'burn') throw new Error('Expected a burn')
    ship.hold = 'target'
    const pilot = createPilot()
    const guide = createBurnGuidance(ship, leg.node, leg.before, 0, leg.limit)
    let time = now
    let settled = Infinity
    for (let i = 0; i < 10_000; i++) {
      const trial = guide.plan(time, 1 / 60, 0)
      if (!trial) break
      const force = pilot.plan(ship, trial.controls, trial.target, 0, null)
      if (guide.stats().phase === 'waiting') settled = Math.min(settled, time - now)
      guide.accept(force, trial.seconds)
      pilot.commit(ship, trial.seconds)
      time += trial.seconds
    }
    expect(guide.stats().phase).toBe('complete')
    expect(settled).toBeLessThan(lead - 10)
  },
)
