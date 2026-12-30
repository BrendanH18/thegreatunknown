import type * as Rapier from '@dimforge/rapier3d-compat'
import type { Body, Ship, Surface, Vec3 } from '../core/contracts'
import { bodyRotation } from '../core/frames'
import { surfaceModule } from '../core/surfaceModule'
import { createLocalPose, type LocalPose } from '../core/localPose'
import { rotate } from '../ship/attitude'
import type { createLocalForce } from '../ship/localForce'
import { airSample, evaluateAir } from './air'
import { rotatingField, type Patch } from './contactPatch'
import { norm, unit, vec } from './vectors'

let library: Promise<typeof Rapier> | undefined
const loadRapier = /* @__PURE__ */ surfaceModule(
  'rapier',
  () => import('@dimforge/rapier3d-compat'),
)

export function landingRuntime() {
  return (library ??= loadRapier()
    .then(async (R) => {
      await R.init()
      return R
    })
    .catch((error) => {
      library = undefined
      throw error
    }))
}

const zero = vec()
const identity = { ...zero, w: 1 }
const inertia = vec(36000, 36000, 36000)
const axes = ['x', 'y', 'z'] as const

// The account page checks the same stationary footprint without running a solver.
export const footRadius = 0.25
export const nearPadGap = 0.015
export const feet = [
  [-3, -3, 7.75],
  [-3, 3, 7.75],
  [3, -3, 7.75],
  [3, 3, 7.75],
] as const
// Half extents followed by centre in ship coordinates.
export const hullBoxes = [
  [1.6, 1.6, 6.65, 0, 0.24, -0.95],
  [1.1, 1.15, 4.3, -4, -0.62, 0.45],
  [1.95, 1.1, 3.1, -6.7, 0.3, 3],
  [1.1, 1.15, 4.3, 4, -0.62, 0.45],
  [1.95, 1.1, 3.1, 6.7, 0.3, 3],
] as const

// The Earth Return rig admits a fixed 25 cm grid and a 4 m corridor on
// large bodies. Here the patch can move with a hovering pilot, including
// on small moons. Use the same ENU, rotating field, pads and hull proxies.
export function landingPatch(body: Body, ship: Ship, surface: Surface, time: number) {
  const q = { ...identity }
  bodyRotation(body, time, q)
  const up = unit(ship.position)
  rotate(q, up, up, -1)
  const height = surface.height(body, up)
  const anchor = body.radius + height
  const parent = { id: body.id, parent: null, position: zero, velocity: zero }
  const bridge = createLocalPose(body, parent, 0, up, height, time)
  function fixed(axis: Vec3) {
    bridge.impulseToInertial(axis, axis)
    rotate(q, axis, axis, -1)
    return axis
  }
  const east = fixed(vec(1))
  const north = fixed(vec(0, 1))
  const cells = 48
  const width = cells + 1
  const vertices = new Float32Array(width * width * 3)
  const indices = new Uint32Array(cells * cells * 6)
  const ray = vec()
  for (let row = 0; row <= cells; row++) {
    for (let col = 0; col <= cells; col++) {
      const x = col - cells / 2
      const y = row - cells / 2
      const d = Math.hypot(x, y, anchor)
      ray.x = (anchor * up.x + x * east.x + y * north.x) / d
      ray.y = (anchor * up.y + x * east.y + y * north.y) / d
      ray.z = (anchor * up.z + x * east.z + y * north.z) / d
      // Displace each radial sample, then project it back to the tangent
      // frame. Even a height of zero retains the sphere's curvature.
      const scale = (body.radius + surface.height(body, ray)) / d
      if (!(scale > 0 && Number.isFinite(scale))) throw Error('Invalid terrain sample')
      const i = row * width + col
      vertices[3 * i] = x * scale
      vertices[3 * i + 1] = y * scale
      vertices[3 * i + 2] = anchor * (scale - 1)
      if (row < cells && col < cells)
        indices.set([i, i + 1, i + width, i + 1, i + width + 1, i + width], 6 * (row * cells + col))
    }
  }
  const patch: Patch = {
    kind: body.kind,
    radius: body.radius,
    height,
    up,
    east,
    north,
    vertices,
    indices,
    // The caller supplies an already seeded surface and checks eligibility.
    seed: 0,
    excluded: new Uint8Array(0),
  }
  const field = rotatingField(patch, body.spinRate, body.mu / anchor ** 2)
  const pose: LocalPose = {
    position: vec(),
    velocity: vec(),
    angularVelocity: vec(),
    attitude: { ...identity },
  }
  bridge.toLocal(ship, pose)
  return { bridge, vertices, indices, field, pose }
}

export function landingContact(
  R: typeof Rapier,
  body: Body,
  ship: Ship,
  surface: Surface,
  time: number,
) {
  const { bridge, vertices, indices, field, pose } = landingPatch(body, ship, surface, time)
  const { position: p, velocity: v, angularVelocity: w, attitude: q } = pose
  const world = new R.World(vec())
  const events = new R.EventQueue(true)
  let mass = ship.dryMass + ship.fuel
  function dispose() {
    events.free()
    world.free()
  }
  try {
    world.numInternalPgsIterations = 10
    const material = (c: Rapier.ColliderDesc) => c.setDensity(0).setFriction(0.65).setRestitution(0)
    // An internal triangle edge can catch a round foot and hold the ship
    // on a diagonal. Use adjacent faces for the contact normals so the
    // gear can roll onto a third foot on the same terrain.
    const ground = world.createCollider(
      material(R.ColliderDesc.trimesh(vertices, indices, R.TriMeshFlags.FIX_INTERNAL_EDGES)),
    )
    ground.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
    const rigid = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(p.x, p.y, p.z)
        .setRotation(q)
        .setLinvel(v.x, v.y, v.z)
        .setAngvel(w)
        .setAdditionalMassProperties(mass, zero, inertia, identity)
        .setCanSleep(false)
        .setCcdEnabled(true),
    )
    const attach = (c: Rapier.ColliderDesc) => world.createCollider(material(c), rigid)
    const pads = feet.map(([x, y, z]) =>
      attach(R.ColliderDesc.ball(footRadius).setTranslation(x, y, z)),
    )
    const hull = hullBoxes.map(([a, b, c, x, y, z]) =>
      attach(R.ColliderDesc.cuboid(a, b, c).setTranslation(x, y, z)),
    )

    const reading = {
      padClearance: 0,
      nearPads: 0,
      loadedMask: 0,
      upNs: 0,
      weightNs: 0,
      closingMps: 0,
      slipMps: 0,
      hull: false,
      tilt: 0,
      gravity: 0,
    }
    const point = vec()
    const projection = new R.PointProjection(vec(), false)
    const contact = new R.ShapeContact(0, vec(), vec(), vec(), vec())
    function measure() {
      reading.padClearance = Infinity
      reading.nearPads = 0
      for (const pad of pads) {
        pad.translation(point)
        if (!ground.projectPoint(point, false, projection)) throw Error('Missing ground')
        const b = projection.point
        const gap =
          Math.sign(point.z - b.z) * Math.hypot(point.x - b.x, point.y - b.y, point.z - b.z) -
          footRadius
        if (Math.abs(gap) < nearPadGap) reading.nearPads++
        reading.padClearance = Math.min(gap, reading.padClearance)
      }
      for (const part of hull) if (ground.contactCollider(part, 0, contact)) reading.hull = true
      field.sample(p, v, w)
      reading.gravity = -field.g.z
      reading.tilt = (Math.acos(Math.min(1, 2 * (q.x * q.x + q.y * q.y) - 1)) * 180) / Math.PI
    }
    measure()

    const handles = new Map(pads.map((pad, i) => [pad.handle, i]))
    let loaded = false
    let compression = 0
    function reaction(event: Rapier.TempContactForceEvent) {
      if (!(event.totalForceMagnitude() > 0)) return
      const id = event.collider1() === ground.handle ? event.collider2() : event.collider1()
      const i = handles.get(id)
      if (i === undefined) {
        reading.hull = true
        return
      }
      loaded = true
      reading.loadedMask |= 1 << i
      // Use incoming point velocity, including rotation about the centre.
      const hit = ground.contactCollider(pads[i]!, 0.1, contact)
      if (!hit) throw Error('Missing pad contact')
      const x = hit.point1.x - p.x,
        y = hit.point1.y - p.y,
        z = hit.point1.z - p.z
      const u = v.x + w.y * z - w.z * y
      const s = v.y + w.z * x - w.x * z
      const t = v.z + w.x * y - w.y * x
      const n = hit.normal1
      const normal = u * n.x + s * n.y + t * n.z
      compression = Math.max(compression, -normal)
      reading.closingMps = Math.max(reading.closingMps, -normal)
      reading.slipMps = Math.max(
        reading.slipMps,
        Math.sqrt(Math.max(0, u * u + s * s + t * t - normal * normal)),
      )
    }

    const sample = airSample()
    const gas = vec()
    const force = vec()
    const torque = vec()
    const state = {
      frameId: body.id,
      position: vec(),
      velocity: vec(),
      angularVelocity: vec(),
      attitude: { ...identity },
    }
    function advance(seconds: number, motor: ReturnType<typeof createLocalForce>, id: number) {
      reading.loadedMask = reading.upNs = reading.weightNs = 0
      reading.closingMps = reading.slipMps = 0
      const speed = norm(v) + 11 * norm(w)
      if (!(speed < 150)) throw Error('Outside local speed range')
      const steps = Math.max(4, Math.ceil(((speed + 1) * seconds) / 0.01))
      for (let i = 0; i < steps; i++) {
        const from = (i / steps) * seconds
        const to = ((i + 1) / steps) * seconds
        const h = to - from
        const part = motor.sample(id, from, to, q)
        // A shared-tank cutoff can fall anywhere inside this substep.
        // The remainder contributes no motor impulse, even for a tiny burn.
        const fraction = (part.end - from) / h
        const kg = part.kg
        field.sample(p, v, w)
        if (body.atmosphere) {
          bridge.toInertial(pose, state)
          evaluateAir(body, state, kg, sample)
          bridge.impulseToLocal(sample.acceleration, gas)
        }
        for (const k of axes) {
          force[k] = fraction * part.force[k] + kg * gas[k]
          torque[k] = fraction * part.torque[k] + inertia[k] * field.angularAcceleration[k]
        }
        if (kg !== mass) {
          rigid.setAdditionalMassProperties(kg, zero, inertia, identity, true)
          mass = kg
        }
        rigid.resetForces(true)
        rigid.resetTorques(true)
        rigid.addForce(force, true)
        rigid.addTorque(torque, true)
        Object.assign(world.gravity, field.g)
        world.timestep = h
        // Lump the four strut dampers into one dissipative pulse per
        // measured compression. Rapier scales rates by 1 / (1 + h * d).
        // Ignore solver chatter and don't damp flight or opening pads.
        const damping = (30 * Math.max(0, compression - 0.005)) / h
        rigid.setLinearDamping(damping)
        rigid.setAngularDamping(damping)
        compression = 0
        world.step(events)
        loaded = false
        events.drainContactForceEvents(reaction)
        const vz = v.z
        rigid.linvel(v)
        rigid.angvel(w)
        rigid.translation(p)
        rigid.rotation(q)
        reading.weightNs -= kg * field.g.z * h
        if (loaded) reading.upNs += kg * (v.z - vz - field.g.z * h) - force.z * h
      }
      measure()
    }

    function rest() {
      compression = 0
      Object.assign(v, zero)
      Object.assign(w, zero)
      rigid.setLinvel(zero, true)
      rigid.setAngvel(zero, true)
    }

    return { bridge, pose, reading, advance, rest, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}
