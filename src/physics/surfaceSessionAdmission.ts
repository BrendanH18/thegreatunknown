import type { Ship, Vec3 } from '../core/contracts'
import { engineExhaust } from '../ship/burn'

export { matches, same, writable }
export type Owner = { ship: Ship; time: number; generation: number; engineLevel?: number }
export type Expected = Owner & { owner: Owner; site: Vec3 }
const owners = new WeakSet<Owner>()
const ships = new WeakSet<Ship>()
type XYZ = Pick<Vec3, 'x' | 'y' | 'z'>
const same = (a: XYZ, b: XYZ) => a.x === b.x && a.y === b.y && a.z === b.z
function matches(a: Ship, b: Ship) {
  return (
    a.frameId === b.frameId &&
    a.landed === b.landed &&
    a.hold === b.hold &&
    a.fuel === b.fuel &&
    a.deltaV === b.deltaV &&
    a.integrity === b.integrity &&
    a.heat === b.heat &&
    a.dryMass === b.dryMass &&
    same(a.position, b.position) &&
    same(a.velocity, b.velocity) &&
    same(a.angularVelocity, b.angularVelocity) &&
    same(a.attitude, b.attitude) &&
    a.attitude.w === b.attitude.w
  )
}
function writable(o: Owner) {
  return (
    Object.getOwnPropertyDescriptor(o, 'ship')?.writable &&
    Object.getOwnPropertyDescriptor(o, 'time')?.writable
  )
}
function independent(a: Ship, b: Ship) {
  return (
    a !== b &&
    a.position !== b.position &&
    a.velocity !== b.velocity &&
    a.angularVelocity !== b.angularVelocity &&
    a.attitude !== b.attitude
  )
}

/** The same check runs at dispatch, after preparation and at admission. */
export function surfaceAdmission(owner: Owner, expected: Expected) {
  const { time: epoch, generation } = owner
  const snapshot = expected.ship
  // Only the original stock pair may omit the level. Adding or deleting
  // even an explicit zero invalidates the admitted evidence.
  const supplied = 'engineLevel' in owner
  const engineLevel = owner.engineLevel ?? 0
  const exhaust = engineExhaust(engineLevel)
  function levelMatches(record: Owner) {
    return supplied
      ? Object.hasOwn(record, 'engineLevel') && record.engineLevel === engineLevel
      : !('engineLevel' in record)
  }
  if (!levelMatches(owner) || !levelMatches(expected)) throw RangeError('Unmatched engine level')
  const published = owner.ship
  if (!(
    owner === expected.owner &&
    writable(owner) &&
    !owners.has(owner) &&
    !ships.has(published) &&
    Number.isSafeInteger(generation) &&
    generation > 0 &&
    generation === expected.generation &&
    epoch === expected.time &&
    Number.isFinite(epoch) &&
    Math.abs(epoch) < 1e9 &&
    independent(published, snapshot) &&
    matches(published, expected.ship)
  ))
    throw RangeError('Stale owner or generation')
  const ship = structuredClone(published)
  if (!(
    ship.frameId === 'moon' &&
    ship.hold === 'manual' &&
    ship.landed === false &&
    ship.dryMass === 6000 &&
    Number.isFinite(ship.fuel) &&
    ship.fuel >= 0 &&
    ship.fuel <= 18000 &&
    ship.integrity === 1 &&
    ship.heat === 0 &&
    Number.isFinite(ship.deltaV) &&
    ship.deltaV >= 0 &&
    Math.abs(ship.deltaV - exhaust * Math.log1p(ship.fuel / ship.dryMass)) < 1e-8 &&
    Math.abs(Math.hypot(ship.attitude.x, ship.attitude.y, ship.attitude.z, ship.attitude.w) - 1) <
      1e-8
  ))
    throw RangeError('Unsupported lunar ship')
  const site = { ...expected.site }
  return {
    epoch,
    generation,
    engineLevel,
    exhaust,
    levelMatches,
    ship,
    site,
    snapshot,
    register() {
      owners.add(owner)
      ships.add(published)
    },
    replace(previous: Ship, next: Ship) {
      ships.delete(previous)
      ships.add(next)
    },
    release(current: Ship) {
      owners.delete(owner)
      ships.delete(current)
    },
    unchanged(live: Owner, received: Expected) {
      return (
        live === owner &&
        live.ship === published &&
        received.ship === snapshot &&
        received.owner === owner &&
        same(received.site, site) &&
        live.generation === generation &&
        received.generation === generation &&
        live.time === epoch &&
        received.time === epoch &&
        levelMatches(live) &&
        levelMatches(received) &&
        writable(live) &&
        independent(published, snapshot) &&
        matches(live.ship, ship) &&
        matches(snapshot, ship)
      )
    },
  }
}
