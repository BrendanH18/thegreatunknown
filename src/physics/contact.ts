import type { Collider, ColliderDesc, TempContactForceEvent } from '@dimforge/rapier3d-compat'
import type { Borrowed, Quaternion, State, Vec3 } from '../core/contracts'
import { basisChange, prepare, rotatingField, type Patch } from './contactPatch'

const zero = { x: 0, y: 0, z: 0 }
const identity = { ...zero, w: 1 }
const inertia = { x: 36000, y: 36000, z: 36000 }
const dt = 1 / 60
const norm = (v: Vec3) => Math.hypot(v.x, v.y, v.z)

async function initialize() {
  const rapier = await import('@dimforge/rapier3d-compat')
  await rapier.init()
  return rapier
}
let runtime: ReturnType<typeof initialize> | undefined

// Static 128 m patch. A grade towards east superimposed on spherical sag.
function terrain(radius: number, grade: number) {
  const vertices = new Float32Array(33 * 33 * 3)
  const indices = new Uint32Array(32 * 32 * 6)
  for (let j = 0; j <= 32; j++) {
    for (let i = 0; i <= 32; i++) {
      const x = 4 * i - 64,
        y = 4 * j - 64,
        k = 33 * j + i
      const r2 = x * x + y * y
      vertices.set([x, y, grade * x - r2 / (radius + Math.sqrt(radius * radius - r2))], 3 * k)
      if (i < 32 && j < 32) indices.set([k, k + 1, k + 33, k + 1, k + 34, k + 33], 6 * (32 * j + i))
    }
  }
  return { vertices, indices }
}

interface Initial extends State {
  attitude: Quaternion // ship to patch
  spin: Vec3 // relative angular velocity in patch axes
  kg: number
  gravity: number
  radius: number
  grade?: number
  friction?: number
  restitution?: number
}
type Sample = (
  from: number,
  to: number,
  attitude: Readonly<Quaternion>,
) => Borrowed<{
  end: number
  kg: number
  force: Vec3
  torque: Vec3
}>

function checkMass(kg: number) {
  if (!(kg >= 5976 && kg <= 24000)) throw new RangeError('Invalid local mass')
}

function construct(
  R: Awaited<ReturnType<typeof initialize>>,
  initial: Borrowed<Initial>,
  rate: number,
  patch?: Patch,
) {
  const { kg, gravity, radius, grade = 0, friction = 0.45, restitution = 0.05 } = initial
  const p = { ...initial.position },
    v = { ...initial.velocity },
    w = { ...initial.spin },
    q = { ...initial.attitude }
  checkMass(kg)
  if (!(
    gravity > 0 &&
    gravity <= 20 &&
    radius >= 1e6 &&
    radius <= 1e7 &&
    Math.abs(grade) <= 0.5 &&
    Math.abs(rate) <= 0.001 &&
    (patch ? !grade && Math.max(Math.abs(p.x), Math.abs(p.y)) < 4 : rate === 0) &&
    friction >= 0 &&
    friction <= 2 &&
    restitution >= 0 &&
    restitution <= 1 &&
    norm(p) <= (patch ? 64 : 48) &&
    norm(v) <= 150 &&
    norm(w) <= 10 &&
    Math.abs(Math.hypot(q.x, q.y, q.z, q.w) - 1) < 1e-6
  ))
    throw new RangeError('Invalid contact trial')

  const field = patch && rotatingField(patch, rate, gravity)
  let world = new R.World({ x: 0, y: 0, z: -gravity })
  const events = new R.EventQueue(true)
  try {
    world.numSolverIterations = 4
    world.numInternalPgsIterations = 10
    world.maxCcdSubsteps = 1
    const mesh = patch ?? terrain(radius, grade)
    let ceiling = -Infinity
    if (patch)
      for (let i = 2; i < mesh.vertices.length; i += 3)
        ceiling = Math.max(ceiling, mesh.vertices[i]!)
    function material(shape: ColliderDesc) {
      return shape.setDensity(0).setFriction(friction).setRestitution(restitution)
    }
    // On the 25 cm mesh FIX_INTERNAL_EDGES delayed the first load until
    // after 10 mm of pad intrusion. Preserve the sampled triangles here.
    let ground = world.createCollider(
      material(
        R.ColliderDesc.trimesh(
          mesh.vertices,
          mesh.indices,
          patch ? undefined : R.TriMeshFlags.FIX_INTERNAL_EDGES,
        ),
      ),
    )
    ground.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
    let ship = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(p.x, p.y, p.z)
        .setRotation(q)
        .setLinvel(v.x, v.y, v.z)
        .setAngvel(w)
        .setAdditionalMassProperties(kg, zero, inertia, identity)
        .setCanSleep(false)
        .setCcdEnabled(true),
    )
    const parts: Collider[] = []
    for (const x of [-3, 3])
      for (const y of [-3, 3])
        parts.push(
          world.createCollider(
            material(R.ColliderDesc.ball(0.25).setTranslation(x, y, 7.75)),
            ship,
          ),
        )
    // Conservative boxes for pressure hull, engines and outboard radiators.
    function box(x: number, y: number, z: number, a: number, b: number, c: number) {
      parts.push(
        world.createCollider(
          material(R.ColliderDesc.cuboid(a, b, c).setTranslation(x, y, z)),
          ship,
        ),
      )
    }
    box(0, 0.24, -0.95, 1.6, 1.6, 6.65)
    for (const side of [-1, 1]) {
      box(4 * side, -0.62, 0.45, 1.1, 1.15, 4.3)
      box(6.7 * side, 0.3, 3, 1.95, 1.1, 3.1)
    }

    const stats = {
      kg,
      centreClearance: 0,
      padClearance: 0,
      eastNs: 0,
      northNs: 0,
      upNs: 0,
      hull: false,
      closingMps: 0,
      slipMps: 0,
      penetration: 0,
      loadedPads: 0,
      loadedPadMask: 0,
      nearPadMask: 0,
      contactSeconds: 0,
      separationSeconds: 0,
      substeps: 0,
      firstLoad: -1,
      snapshotBytes: 0,
      impulseSeconds: 0,
    }
    const state = { position: p, velocity: v, spin: w, attitude: q }
    const point = { ...zero },
      projection = new R.PointProjection({ ...zero }, false)
    function distance(a: Vec3) {
      if (!ground.projectPoint(a, false, projection)) throw new Error('Missing patch')
      const b = projection.point
      return Math.sign(a.z - b.z) * Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
    }
    const gaps = new Float64Array(4)
    const normals = Array.from({ length: 4 }, () => ({ ...zero }))
    function clearance() {
      stats.centreClearance = distance(p)
      stats.padClearance = Infinity
      stats.nearPadMask = 0
      for (let i = 0; i < 4; i++) {
        parts[i]!.translation(point)
        const gap = distance(point) - 0.25
        gaps[i] = gap
        // Proximity is geometry only. Keep it independent of force events.
        if (Math.abs(gap) <= 0.001) stats.nearPadMask |= 1 << i
        stats.padClearance = Math.min(stats.padClearance, gap)
        const n = normals[i]!,
          b = projection.point
        n.x = (point.x - b.x) / (gap + 0.25)
        n.y = (point.y - b.y) / (gap + 0.25)
        n.z = (point.z - b.z) / (gap + 0.25)
      }
    }
    clearance()

    // Force events identify loaded parts. Do not sum their magnitudes
    // across CCD solves. Recover net impulse from momentum below.
    const hits = new Map(parts.map((c, i) => [c.handle, i]))
    const contactPoint = new R.ShapeContact(0, { ...zero }, { ...zero }, { ...zero }, { ...zero })
    function depth() {
      for (let i = 0; i < parts.length; i++) {
        const hit = ground.contactCollider(parts[i]!, 0, contactPoint)
        if (hit) stats.penetration = Math.max(stats.penetration, -hit.distance)
      }
    }
    depth()
    for (const part of parts) {
      part.translation(point)
      if (distance(point) < 0) throw new RangeError('Buried collider')
    }
    if (stats.penetration > 0.001 || stats.centreClearance <= 0 || stats.padClearance < -0.001)
      throw new RangeError('Embedded contact trial')
    let contact = false
    function read(event: TempContactForceEvent) {
      const handle = event.collider1() === ground.handle ? event.collider2() : event.collider1()
      const part = hits.get(handle)!
      if (!(event.totalForceMagnitude() > 0)) return
      contact = true
      if (part < 4) {
        if (!(stats.loadedPadMask & (1 << part))) stats.loadedPads++
        stats.loadedPadMask |= 1 << part
      } else stats.hull = true
      // Estimate incoming slip and closure at the nearest point after
      // resolution, using pre-step translation and angular velocity.
      const hit = ground.contactCollider(parts[part]!, 0.1, contactPoint)
      if (!hit) throw new Error('Contact outside sampling range')
      const a = hit.point1
      const x = a.x - p.x,
        y = a.y - p.y,
        z = a.z - p.z
      const u = v.x + w.y * z - w.z * y,
        s = v.y + w.z * x - w.x * z,
        t = v.z + w.x * y - w.y * x
      // Only the synthetic fixture has an analytic surface normal.
      const nx = a.x / radius - grade,
        ny = a.y / radius
      const normal = hit.normal1
      const speed = patch
        ? u * normal.x + s * normal.y + t * normal.z
        : (u * nx + s * ny + t) / Math.hypot(nx, ny, 1)
      stats.closingMps = Math.max(stats.closingMps, -speed)
      stats.slipMps = Math.max(
        stats.slipMps,
        Math.sqrt(Math.max(0, u * u + s * s + t * t - speed * speed)),
      )
    }
    const turn = { ...zero }
    let disposed = false,
      busy = false
    function ready() {
      if (disposed) throw Error('Disposed contact world')
      if (busy) throw Error('Contact transaction in progress')
    }
    function reset() {
      stats.hull = false
      stats.eastNs = stats.northNs = stats.upNs = 0
      stats.penetration = stats.closingMps = stats.slipMps = stats.substeps = 0
      stats.firstLoad = -1
      stats.impulseSeconds = 0
    }

    // Bounded input journal between full WASM checkpoints. A pose reset
    // alone loses contact manifolds and solver history on a rejected trial.
    const stride = 11,
      checkpointSteps = 512,
      maxSteps = 1024
    const history = new Float64Array(patch ? stride * (checkpointSteps + maxSteps) : 0)
    let used = 0,
      snapshot: Uint8Array | undefined
    const impulse = { ...zero }
    function solve(mass: number, h: number, force: Vec3, torque: Vec3, g: Vec3) {
      if (mass !== stats.kg) {
        ship.setAdditionalMassProperties(mass, zero, inertia, identity, true)
        stats.kg = mass
      }
      ship.resetForces(true)
      ship.resetTorques(true)
      // A cutoff can leave a sub-nanosecond remainder. Rapier's inverse
      // timestep can overflow or kick a loaded pad. Transfer only the
      // external impulses here, deferring <0.3 µm of point motion.
      if (h < 1e-9) {
        ship.recomputeMassPropertiesFromColliders()
        impulse.x = (force.x + mass * g.x) * h
        impulse.y = (force.y + mass * g.y) * h
        impulse.z = (force.z + mass * g.z) * h
        ship.applyImpulse(impulse, true)
        impulse.x = torque.x * h
        impulse.y = torque.y * h
        impulse.z = torque.z * h
        ship.applyTorqueImpulse(impulse, true)
        return false
      }
      ship.addForce(force, true)
      ship.addTorque(torque, true)
      Object.assign(world.gravity, g)
      world.timestep = h
      world.step(events)
      return true
    }
    let checkpointMass = kg
    function rollback() {
      const old = world
      world = R.World.restoreSnapshot(snapshot!)
      ground = world.getCollider(ground.handle)
      ship = world.getRigidBody(ship.handle)
      for (let i = 0; i < parts.length; i++) parts[i] = world.getCollider(parts[i]!.handle)
      old.free()
      stats.kg = checkpointMass
      const vector = (i: number) => ({ x: history[i]!, y: history[i + 1]!, z: history[i + 2]! })
      for (let i = 0; i < used; i += stride)
        solve(history[i]!, history[i + 1]!, vector(i + 2), vector(i + 5), vector(i + 8))
      events.clear()
    }
    function substep(from: number, end: number, mass: number, force: Vec3, torque: Vec3) {
      checkMass(mass)
      if (!(norm(force) <= 300000 && norm(torque) <= 20000)) throw RangeError('Invalid loads')
      const h = end - from
      field?.sample(p, v, w)
      const g = field?.g ?? world.gravity
      const alpha = field?.angularAcceleration ?? zero
      turn.x = torque.x + inertia.x * alpha.x
      turn.y = torque.y + inertia.y * alpha.y
      turn.z = torque.z + inertia.z * alpha.z
      if (patch) {
        history[used++] = mass
        history[used++] = h
        history[used++] = force.x
        history[used++] = force.y
        history[used++] = force.z
        history[used++] = turn.x
        history[used++] = turn.y
        history[used++] = turn.z
        history[used++] = g.x
        history[used++] = g.y
        history[used++] = g.z
      }
      stats.substeps++
      if (!solve(mass, h, force, turn, g)) {
        stats.impulseSeconds += h
        if (stats.contactSeconds > 0) stats.contactSeconds += h
        else stats.separationSeconds += h
        ship.linvel(v)
        ship.angvel(w)
        return
      }
      stats.loadedPads = 0
      stats.loadedPadMask = 0
      contact = false
      events.drainContactForceEvents(read)
      const x = v.x,
        y = v.y,
        z = v.z
      ship.linvel(v)
      if (contact) {
        if (stats.firstLoad < 0) stats.firstLoad = end
        stats.eastNs += mass * (v.x - x - g.x * h) - force.x * h
        stats.northNs += mass * (v.y - y - g.y * h) - force.y * h
        stats.upNs += mass * (v.z - z - g.z * h) - force.z * h
      }
      stats.contactSeconds = contact ? stats.contactSeconds + h : 0
      stats.separationSeconds = contact ? 0 : stats.separationSeconds + h
      ship.translation(p)
      if (patch || p.z - grade * p.x < 13) depth()
      ship.angvel(w)
      ship.rotation(q)
      if (
        patch &&
        !(
          Math.max(Math.abs(p.x), Math.abs(p.y)) < 4 &&
          norm(p) <= 64 &&
          Number.isFinite(norm(v) + norm(w) + Math.hypot(q.x, q.y, q.z, q.w))
        )
      )
        throw RangeError('Outside patch envelope')
    }

    function step(mass: number, force: Vec3 = zero, torque: Vec3 = zero): Readonly<typeof stats> {
      ready()
      if (patch) throw Error('Use advance with sampled terrain')
      checkMass(mass)
      const speed = norm(v) + 11 * norm(w)
      if (!(
        norm(force) <= 300000 &&
        norm(torque) <= 20000 &&
        speed <= 300 &&
        Math.max(Math.abs(p.x), Math.abs(p.y)) + dt * (speed + 2) < 52
      ))
        throw RangeError('Outside local envelope')
      reset()
      const count = Math.max(4, Math.ceil(((speed + 2) * dt) / 0.025))
      for (let i = 0; i < count; i++)
        substep((i * dt) / count, ((i + 1) * dt) / count, mass, force, torque)
      clearance()
      return stats
    }

    const prior = structuredClone(state),
      priorStats = { ...stats }
    function copyState(out: typeof state, src: typeof state) {
      Object.assign(out.position, src.position)
      Object.assign(out.velocity, src.velocity)
      Object.assign(out.spin, src.spin)
      Object.assign(out.attitude, src.attitude)
    }
    function advance(
      seconds: number,
      sample: Sample,
      commit?: (seconds: number) => void,
    ): Readonly<typeof stats> {
      ready()
      if (!patch || !(seconds > 0 && seconds <= dt)) throw RangeError('Invalid sampled interval')
      if (!snapshot || used >= checkpointSteps * stride) {
        snapshot = world.takeSnapshot()
        checkpointMass = stats.kg
        used = 0
      }
      const mark = used
      copyState(prior, state)
      Object.assign(priorStats, stats)
      busy = true
      try {
        reset()
        stats.snapshotBytes = snapshot.byteLength
        let from = 0
        while (from < seconds) {
          const speed = norm(v) + 11 * norm(w)
          // All proxies fit inside 11 m. Above the patch leave at least
          // 0.5 m in reserve. Near terrain target 5 mm per CCD solve.
          const limit =
            p.z > ceiling + 12
              ? Math.min(dt / 4, 0.5 / (speed + 2))
              : Math.min(dt / 8, 0.005 / (speed + 2))
          const to = Math.min(seconds, from + limit)
          if (!(
            speed <= 300 &&
            stats.substeps < maxSteps &&
            Math.max(Math.abs(p.x), Math.abs(p.y)) + (to - from) * (norm(v) + 2) < 4
          ))
            throw RangeError('Outside patch envelope')
          const { end, kg, force, torque } = sample(from, to, q)
          if (!(end > from && end <= to)) throw RangeError('Invalid load boundary')
          substep(from, end, kg, force, torque)
          from = end
        }
        clearance()
        if (!(stats.padClearance > -0.25 && stats.centreClearance > 0))
          throw RangeError('Tunnelling')
        commit?.(seconds)
        return stats
      } catch (error) {
        used = mark
        rollback()
        copyState(state, prior)
        clearance()
        Object.assign(stats, priorStats)
        throw error
      } finally {
        busy = false
      }
    }
    function dispose() {
      if (busy) throw Error('Contact transaction in progress')
      if (!disposed) {
        events.free()
        world.free()
        snapshot = undefined
      }
      disposed = true
    }
    function hullClear() {
      for (let i = 4; i < parts.length; i++)
        if (ground.contactCollider(parts[i]!, 0.001, contactPoint)) return false
      return true
    }
    return {
      version: R.version(),
      state,
      stats,
      gaps,
      normals,
      hullClear,
      step,
      advance,
      dispose,
      ready,
    }
  } catch (error) {
    events.free()
    world.free()
    throw error
  }
}

/** Private 1× proof. Supply ENU newtons through COM and N m, excluding gravity.
 * Sample at the current pose up to the next load boundary. Commit once,
 * synchronously, only after validation. Borrowed readings expire on replacement. */
export async function createContact(initial: Borrowed<Initial>, surface?: Patch, rate = 0) {
  let current = surface && prepare(surface, initial.radius)
  const copy = structuredClone(initial)
  const mu = copy.gravity * (copy.radius + (current?.height ?? 0)) ** 2
  const R = await (runtime ??= initialize().catch((error) => {
    runtime = undefined
    throw error
  }))
  let active = construct(R, copy, rate, current)
  function replace(next: Patch) {
    active.ready()
    if (!current || active.stats.hull || !active.hullClear()) throw Error('Cannot replace patch')
    const surface = prepare(next, copy.radius)
    const change = basisChange(current, surface)
    const s = active.state
    const candidate = construct(
      R,
      {
        ...copy,
        gravity: mu / (copy.radius + surface.height) ** 2,
        kg: active.stats.kg,
        position: change.position(s.position),
        velocity: change.vector(s.velocity),
        spin: change.vector(s.spin),
        attitude: change.attitude(s.attitude),
      },
      rate,
      surface,
    )
    let maxGap = 0
    try {
      if (!candidate.hullClear()) throw RangeError('Insufficient hull clearance')
      for (let i = 0; i < 4; i++) {
        const n = change.vector(active.normals[i]!),
          m = candidate.normals[i]!
        const touching = active.gaps[i]! <= 0
        const remains = candidate.gaps[i]! <= 0
        maxGap = Math.max(maxGap, Math.abs(active.gaps[i]! - candidate.gaps[i]!))
        if (!(
          maxGap <= 0.0001 &&
          touching === remains &&
          Math.hypot(n.x - m.x, n.y - m.y, n.z - m.z) < 0.005
        ))
          throw RangeError('Discontinuous support')
      }
      candidate.stats.contactSeconds = active.stats.contactSeconds
      candidate.stats.separationSeconds = active.stats.separationSeconds
      candidate.stats.loadedPads = active.stats.loadedPads
      candidate.stats.loadedPadMask = active.stats.loadedPadMask
    } catch (error) {
      candidate.dispose()
      throw error
    }
    active.dispose()
    active = candidate
    current = surface
    return maxGap
  }
  return {
    version: active.version,
    get state(): Borrowed<typeof active.state> {
      return active.state
    },
    stats: (): Readonly<typeof active.stats> => active.stats,
    step: (mass: number, force?: Vec3, torque?: Vec3) => active.step(mass, force, torque),
    advance: (seconds: number, sample: Sample, commit?: (seconds: number) => void) =>
      active.advance(seconds, sample, commit),
    replace,
    dispose: () => {
      active.dispose()
      current = undefined
    },
  }
}
