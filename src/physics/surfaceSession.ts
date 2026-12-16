import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Controls, Ship, Vec3 } from '../core/contracts'
import { thrust } from '../ship/burn'
import { createDepartureSupport } from '../ship/departure'
import { createDescent } from '../ship/descent'
import { createLocalForce } from '../ship/localForce'
import { createContact } from './contact'
import { takeDelivery, type ContactTicket } from './contactDeliveryTicket'
import { neutral as idle, tick } from './handover'
import { distance, norm, surfaceOrbit, zero } from './surfaceSessionOrbit'
import {
  surfaceAdmission,
  same,
  matches,
  writable,
  type Owner,
  type Expected,
} from './surfaceSessionAdmission'

type Rig = Awaited<ReturnType<typeof createContact>>
type Phase = 'orbit' | 'trim' | 'landing' | 'settling' | 'supported' | 'launch' | 'released'
const controls = Object.keys(idle) as (keyof Controls)[]

/** Private Sol Moon, one 1× owner. The root supplies an independent
 * admission snapshot and follows owner.ship by identity after each commit.
 * Never give the caller the live rigid body or mutable support evidence. */
export function createSurfaceSession(owner: Owner, expected: Expected, ticket?: ContactTicket) {
  const delivery = takeDelivery(owner, expected, ticket)
  const lease = delivery?.admission ?? surfaceAdmission(owner, expected)
  const { epoch, generation, engineLevel, exhaust, levelMatches, site, snapshot, ship } = lease
  let published = owner.ship
  const admission = structuredClone(ship)
  const flight = delivery?.flight ?? surfaceOrbit(ship, epoch, site, engineLevel)
  const { moon, patch, bridge } = flight
  const gravity = moon.mu / (moon.radius + patch.height) ** 2
  const startFuel = ship.fuel
  const ledger = {
    throttle: 0,
    ticks: 0,
    debits: 0,
    orbitalSeconds: 0,
    localSeconds: 0,
    spentKg: 0,
    accepted: 0,
    deltaKg: 0,
    // Integral of the planned mass flow over the powered intervals.
    meteredKg: 0,
  }
  const time = () => epoch + ledger.ticks * tick
  const stage = structuredClone(ship)
  const force = createLocalForce(stage)
  const manual = { ...idle }
  const axes = [new Vector3(), new Vector3(), new Vector3()] as const
  const matrix = new Matrix4(),
    enu = new Quaternion()
  const ground = { clearance: 0, gravity, velocity: zero, enu }
  let phase: Phase = 'orbit',
    pending = false,
    disposed = false,
    refusal = ''
  let rig: Rig | undefined
  let support: ReturnType<typeof createDepartureSupport> | undefined
  let guide: ReturnType<typeof createDescent> | undefined
  let impact = 0,
    touchdown: number | null = null
  lease.register()
  delivery?.signal.addEventListener('abort', dispose, { once: true })

  function dispose() {
    if (disposed) return
    disposed = true
    delivery?.signal.removeEventListener('abort', dispose)
    if (!pending) retire()
  }

  function current() {
    if (disposed || refusal) throw Error(refusal || 'Disposed surface session')
    if (!(
      expected.owner === owner &&
      expected.ship === snapshot &&
      levelMatches(owner) &&
      levelMatches(expected) &&
      expected.generation === generation &&
      expected.time === epoch &&
      same(expected.site, site) &&
      matches(expected.ship, admission) &&
      owner.ship === published &&
      owner.time === time() &&
      owner.generation === generation &&
      writable(owner) &&
      matches(published, ship)
    )) {
      refusal = 'Stale surface owner'
      throw Error(refusal)
    }
  }
  function ready() {
    if (pending) {
      // Latch invalidation even if the caller restores its slots before the
      // async candidate arrives. Disposal keeps the lease until finally.
      if (!disposed) current()
      throw Error('Surface transaction pending')
    }
    current()
    if (phase === 'released') throw Error('Released surface session')
  }
  function publish() {
    // Only writable plain owner slots are supported. No external callback
    // runs between revalidation and replacement.
    const next = structuredClone(ship)
    lease.replace(published, next)
    published = next
    owner.ship = published
    owner.time = time()
  }
  function charge(next: Ship, orbital: number, throttle: number) {
    // Publish the accepted main command only with its debit. RCS alone
    // and commands on an empty tank cannot light the main plume.
    ledger.throttle = ship.fuel > 0 ? throttle : 0
    ledger.ticks++
    ledger.deltaKg = ship.fuel - next.fuel
    if (ledger.deltaKg > 0) ledger.debits++
    ledger.accepted = ledger.ticks * tick
    if (orbital === tick) ledger.orbitalSeconds = ledger.accepted
    else if (orbital > 0) ledger.orbitalSeconds = (ledger.ticks - 1) * tick + orbital
    ledger.localSeconds = ledger.accepted - ledger.orbitalSeconds
    ledger.meteredKg += (thrust * throttle * orbital) / exhaust
    if (orbital < tick) {
      const { kgPerSecond, poweredSeconds } = force.stats()
      ledger.meteredKg += kgPerSecond * Math.min(tick - orbital, poweredSeconds)
    }
    ledger.spentKg = startFuel - next.fuel
    Object.assign(ship, next)
  }
  function observe(active: Rig) {
    const { velocity } = active.state
    for (let i = 0; i < 3; i++)
      bridge.impulseToInertial(axes[i]!.setScalar(0).setComponent(i, 1), axes[i]!)
    enu.setFromRotationMatrix(matrix.makeBasis(...axes)).normalize()
    ground.clearance = active.stats().padClearance
    ground.velocity = velocity
    ground.gravity = moon.mu / norm(ship.position) ** 2
  }
  function transform(active: Rig, out: Ship) {
    const { position, velocity, attitude, spin } = active.state
    bridge.toInertial({ position, velocity, attitude, angularVelocity: spin }, out)
  }
  function solve(active: Rig, seconds: number, c: Readonly<Controls>, target: Vec3) {
    const id = force.plan(c, target, engineLevel)
    let covered = 0
    try {
      active.advance(
        seconds,
        (a, b, q) => {
          if (a !== covered) throw Error('Missing load')
          const part = force.sample(id, a, b, q)
          covered = part.end
          return part
        },
        (duration) => {
          // C904 rolls back the entire solve if validation or conversion fails.
          const a = active.stats()
          if (covered !== seconds || duration !== seconds || a.hull || !(a.penetration < 0.002))
            throw Error('Unsafe contact')
          if (phase === 'trim' && (a.firstLoad >= 0 || a.padClearance <= 0))
            throw Error('Unexpected trim contact')
          if (phase === 'settling' && !support && a.firstLoad < 0) throw Error('Missed pad load')
          if (
            phase === 'launch' &&
            (a.firstLoad >= 0 || a.loadedPads || a.contactSeconds || !(a.padClearance > 0))
          )
            throw Error('Launch recontact')
          bridge.sample(epoch + (ledger.ticks + 1) * tick)
          transform(active, stage)
          current()
          force.commit(id, duration)
        },
      )
    } catch (error) {
      force.abort(id)
      throw error
    }
  }
  function retire() {
    rig?.dispose()
    rig = undefined
    guide?.cancel()
    support = undefined
    flight.dispose()
    lease.release(published)
  }
  function stop(error: unknown): never {
    refusal = error instanceof Error ? error.message : 'Surface failure'
    throw error
  }

  async function advance(throttle: number) {
    ready()
    if (phase !== 'orbit' || !Number.isFinite(throttle) || throttle < 0 || throttle > 1)
      throw RangeError('Invalid orbital command')
    pending = true
    let candidate: Rig | undefined
    try {
      const { next, hit, safe, full } = flight.sweep(time(), throttle)
      const h = hit.seconds
      if (!safe) {
        current()
        charge(next, tick, throttle)
        publish()
        return { hit }
      }
      const local = {
        position: { ...zero },
        velocity: { ...zero },
        attitude: { ...zero, w: 1 },
        angularVelocity: { ...zero },
      }
      const entryTime = epoch + (ledger.ticks * tick + h)
      bridge.sample(entryTime)
      bridge.toLocal(next, local)
      candidate = await createContact(
        {
          ...local,
          spin: local.angularVelocity,
          kg: next.dryMass + next.fuel,
          radius: moon.radius,
          gravity,
        },
        patch,
        moon.spinRate,
      )
      current()
      const a = candidate.stats()
      if (!(a.padClearance > 0) || a.hull || a.loadedPads) throw Error('Obstructed entry')
      Object.assign(stage, structuredClone(next))
      transform(candidate, stage)
      if (!(
        distance(next.position, stage.position) < 1e-8 &&
        distance(next.velocity, stage.velocity) < 1e-9 &&
        distance(next.angularVelocity, stage.angularVelocity) < 1e-10 &&
        new Quaternion().copy(next.attitude).angleTo(new Quaternion().copy(stage.attitude)) < 1e-7
      ))
        throw Error('Unconvertible lunar entry')
      const entry = structuredClone({
        time: entryTime,
        ship: stage,
        local: candidate.state,
        contact: a,
      })
      solve(candidate, tick - h, { ...idle, throttle }, zero)
      const residual = new Vector3().copy(full.velocity).distanceTo(stage.velocity)
      if (!(residual < 5e-5)) throw Error('Discontinuous split')
      rig = candidate
      candidate = undefined
      charge(stage, h, throttle)
      phase = 'trim'
      observe(rig)
      publish()
      return { hit, safe, entry, residual }
    } catch (error) {
      return stop(error)
    } finally {
      candidate?.dispose()
      pending = false
      if (disposed) retire()
    }
  }

  function arm(launch: boolean) {
    ready()
    if (launch) {
      if (phase !== 'supported' || !support?.permits(ship, ground) || impact >= 0.5)
        throw Error('Unsafe support')
      if (ship.deltaV < 3000) throw Error('Insufficient departure fuel')
    } else if (phase !== 'trim') throw Error('Not trimming')
    guide = createDescent(ship)
    guide.activate(launch ? { mode: 'depart', height: 45, support: support! } : { mode: 'land' })
    phase = launch ? 'launch' : 'landing'
    ship.hold = 'target'
    publish()
  }
  function local(input: Readonly<Controls> = idle) {
    ready()
    if (!rig || phase === 'supported') throw Error('No active local flight')
    pending = true
    try {
      for (const k of controls) {
        const value = input[k]
        if (!Number.isFinite(value)) throw Error('Invalid local command')
        if (phase !== 'trim' && value !== 0) throw Error('Pilot override')
        manual[k] = value
      }
      const cmd = guide?.plan(ground, manual, engineLevel)
      if (guide && !cmd) throw Error('Guidance ' + guide.stats().phase)
      Object.assign(stage, structuredClone(ship))
      const command = cmd?.controls ?? manual
      solve(rig, tick, command, cmd?.target ?? zero)
      charge(stage, 0, command.throttle)
      observe(rig)
      const a = rig.stats()
      if (phase === 'settling' && support) {
        if (support.observe(ground.gravity)) {
          ship.landed = true
          phase = 'supported'
        }
      } else if (phase === 'launch') {
        ship.landed = false
      } else if (a.firstLoad >= 0 || ground.clearance <= 0) {
        guide?.cancel()
        guide = undefined
        ship.hold = 'manual'
        phase = 'settling'
        if (a.firstLoad >= 0) {
          impact = a.closingMps
          touchdown = epoch + ((ledger.ticks - 1) * tick + a.firstLoad)
          support = createDepartureSupport(ship, rig, ledger)
        }
      }
      publish()
    } catch (error) {
      stop(error)
    } finally {
      pending = false
      if (disposed) retire()
    }
  }
  function release() {
    ready()
    if (phase !== 'launch' || !rig || !support?.separated(ground))
      throw Error('No separated launch')
    const a = rig.stats()
    const gate = { ...flight.boundary.departure(ship, time()) }
    if (gate.outcome !== 'release' || a.hull || !(a.separationSeconds > 1 && a.padClearance > 40))
      throw Error('Unsafe release')
    try {
      flight.coverage(time())
    } catch (error) {
      stop(error)
    }
    guide?.cancel()
    ship.hold = 'manual'
    phase = 'released'
    ledger.throttle = 0
    publish()
    rig.dispose()
    rig = undefined
    support = undefined
    return { gate, ship: structuredClone(ship), time: time(), engineLevel }
  }
  function stats() {
    return {
      ...ledger,
      engineLevel,
      generation,
      time: time(),
      phase,
      disposed,
      pending,
      refusal,
      impact,
      touchdown,
    }
  }
  function read() {
    if (pending || disposed) throw Error('Inactive surface session')
    if (!refusal) current()
    if (!rig) throw Error('Not local')
    const s = support?.stats()
    return structuredClone({
      ...rig.state,
      gravity,
      clearance: ground.clearance,
      fuel: ship.fuel,
      dryMass: ship.dryMass,
      contact: rig.stats(),
      streak: s?.streak ?? 0,
      longest: s?.longest ?? 0,
      permitted: !refusal && phase === 'supported' && support!.permits(ship, ground),
      ...stats(),
    })
  }
  return {
    advance,
    local,
    land: () => arm(false),
    depart: () => arm(true),
    read,
    release,
    stats,
    patch() {
      ready()
      return structuredClone(patch)
    },
    dispose,
  }
}
