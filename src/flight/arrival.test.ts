import { Vector3, Quaternion } from 'three/webgpu'
import { describe, expect, it } from 'vitest'
import { bodyRotation, relativeState } from '../core'
import { createEphemeris } from '../physics/ephemeris'
import { solarSystem } from '../universe'
import { photoRig } from './photoPose'
import { flightGround } from '../planet/flightGround'
import { sample } from '../render/precision/route'
import { arrive, arrivalTime, circularStart, createCamera, createGroundCheck } from './arrival'

const sol = solarSystem()
const earth = sol.bodies.find((b) => b.id === 'earth')!
const deg = 180 / Math.PI

describe('insertion at the real Earth', () => {
  it.each([0.46, 1.6])('centres a body once in the presented frame at aspect %s', (aspect) => {
    const { ship, time } = arrive(earth, false)
    const original = structuredClone(ship)
    const tree = createEphemeris(sol)
    const camera = createCamera(tree, ship)
    const frame = { id: 'moon', revision: 1 }
    const view = () => camera(ship, 'chase', aspect, 51, 0, 0, frame)
    const target = { position: new Vector3(), velocity: new Vector3() }
    tree.sample(time + 473)
    const baseline = new Quaternion().copy(camera(ship, 'chase', aspect, 51, 0, 0).attitude)
    for (const id of ['moon', 'earth', 'neptune']) {
      frame.id = id
      frame.revision++
      const pose = view()
      relativeState(tree.frame(id), pose.frame, target)
      const local = target.position
        .sub(pose.position)
        .normalize()
        .applyQuaternion(new Quaternion().copy(pose.attitude).invert())
      expect(local.x).toBeCloseTo(0, 12)
      expect(local.y).toBeCloseTo(0, 12)
      expect(local.z).toBeCloseTo(-1, 12)
    }
    expect(ship).toEqual(original)
    const lock = new Quaternion().copy(view().attitude)
    tree.sample(time + 900000)
    ship.frameId = 'moon'
    ship.position.y += 1234
    Object.assign(ship.attitude, { x: 0, y: 1, z: 0, w: 0 })
    expect(view().attitude).toEqual(lock)
    const pan = camera(ship, 'chase', aspect, 51, 0.3, 0, frame)
    expect(new Quaternion().copy(pan.attitude).angleTo(lock)).toBeCloseTo(0.3, 10)
    expect(camera(ship, 'chase', aspect, 51, 0, 0).attitude).toEqual(baseline)
  })

  it('handles an axial or coincident framing target without corrupting the pose', () => {
    const { ship } = arrive(earth, false)
    const camera = createCamera(createEphemeris(sol), ship)
    const baseline = new Quaternion().copy(camera(ship, 'chase', 1, 51, 0, 0).attitude)
    const frame = { id: 'earth', revision: 1 }
    const down = new Vector3(0, -1, 0).applyQuaternion(baseline)
    Object.assign(ship.position, down.clone().multiplyScalar(7000000))
    const pose = camera(ship, 'chase', 1, 51, 0, 0, frame)
    const forward = new Vector3(0, 0, -1).applyQuaternion(pose.attitude)
    expect(forward.dot(down)).toBeCloseTo(-1, 9)
    Object.assign(ship.position, { x: 0, y: 0, z: 0 })
    frame.revision++
    expect(camera(ship, 'chase', 1, 51, 0, 0, frame).attitude).toEqual(baseline)
  })

  it.each([true, false])(
    'uses a tangent inertial velocity at the right longitude, device=%s',
    (device) => {
      const { ship, time } = arrive(earth, device)
      const pos = new Vector3().copy(ship.position)
      const vel = new Vector3().copy(ship.velocity)
      expect(pos.length() - earth.radius).toBeCloseTo(400_000, 7)
      expect(vel.dot(pos.clone().normalize())).toBeCloseTo(0, 10)
      expect((vel.lengthSq() * pos.length()) / earth.mu).toBeCloseTo(1, 13)
      expect(vel.length()).toBeGreaterThan(7600)
      expect(vel.length()).toBeLessThan(7800)
      const fixed = new Quaternion()
      bodyRotation(earth, time, fixed)
      pos.normalize().applyQuaternion(fixed.invert())
      expect(deg * Math.asin(pos.z)).toBeCloseTo(device ? 10 : 35, 9)
      expect(deg * Math.atan2(pos.y, pos.x)).toBeCloseTo(device ? -30 : -79, 9)
      const tree = createEphemeris(sol)
      tree.sample(time)
      const light = { position: new Vector3(), velocity: new Vector3() }
      relativeState(tree.frame('sun'), tree.frame('earth'), light)
      const dir = light.position.normalize().applyQuaternion(fixed)
      if (device) {
        expect(time).toBe(0)
        expect(dir.dot(pos)).toBeGreaterThan(0.65)
      } else {
        expect(time).toBe(arrivalTime)
        expect(deg * Math.asin(dir.z)).toBeCloseTo(8.1, 0)
        expect(deg * Math.atan2(dir.y, dir.x)).toBeCloseTo(31, 0)
        expect(deg * Math.asin(dir.dot(pos))).toBeGreaterThan(-18)
        expect(dir.dot(pos)).toBeLessThan(0)
      }
    },
  )

  it('has a finite reference azimuth at either pole and rejects invalid orbits', () => {
    for (const lat of [-90, 90]) {
      const ship = circularStart(earth, 0, 10, lat, 175, 0)
      expect(new Quaternion().copy(ship.attitude).length()).toBeCloseTo(1, 14)
    }
    expect(() => circularStart(earth, 0, 0, 30, 0, 0)).toThrow(RangeError)
    expect(() => circularStart(earth, 0, 10, 91, 0, 0)).toThrow(RangeError)
  })

  it('keeps exterior look inertial while the cockpit follows vehicle attitude', () => {
    const { ship } = arrive(earth, false)
    const tree = createEphemeris(sol)
    const camera = createCamera(tree, ship)
    const chase = () => camera(ship, 'chase', 1.6, 51, -0.1, 0.07)
    const before = chase()
    const orientation = new Quaternion().copy(before.attitude)
    const position = new Vector3().copy(before.position)
    const turn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 1)
    const { x, y, z, w } = new Quaternion().copy(ship.attitude).multiply(turn)
    Object.assign(ship.attitude, { x, y, z, w })
    const cockpit = camera(ship, 'cockpit', 1.6, 51, 0, 0)
    expect(cockpit.attitude).toMatchObject(ship.attitude)
    expect(new Quaternion().copy(cockpit.attitude).angleTo(orientation)).toBeGreaterThan(0.5)
    expect(chase().attitude).toEqual(orientation)
    expect(chase().position).toEqual(position)
    const photo = camera(ship, 'photo', 1.6, 51, -0.1, 0.07)
    expect(photo.attitude).toEqual(orientation)
    expect(photo.position).toEqual(position)
  })

  it('fits the vehicle below the horizon, keeps the same ship and follows the local frame', () => {
    const { ship } = arrive(earth, false)
    const original = structuredClone(ship)
    const tree = createEphemeris(sol)
    const camera = createCamera(tree, ship)
    const view = camera(ship, 'chase', 1.6, 51, 0, 0)
    const inverse = new Quaternion().copy(view.attitude).invert()
    const centre = new Vector3().subVectors(ship.position, view.position).applyQuaternion(inverse)
    expect(centre.x).toBeCloseTo(0, 7)
    expect(centre.y).toBeCloseTo(-9.5, 7)
    expect(centre.z).toBeCloseTo(-50, 7)
    const up = new Vector3().copy(ship.position).normalize().applyQuaternion(inverse)
    expect(Math.asin(up.z) * deg).toBeCloseTo(15, 7)
    expect(Math.atan2(up.x, up.y) * deg).toBeCloseTo(14, 7)
    expect(camera(ship, 'chase', 390 / 844, 51, 0, 0)).toBe(view)
    centre
      .subVectors(ship.position, view.position)
      .applyQuaternion(inverse.copy(view.attitude).invert())
    expect(centre.z).toBeCloseTo(-91, 0)
    expect(centre.y).toBeCloseTo(-10.91, 1)
    for (const aspect of [0.1, 0.41, 0.6, 1.2, 4]) {
      camera(ship, 'photo', aspect, 180, Math.PI, 0.2)
      expect(view.fov).toBe(120)
      expect(centre.subVectors(view.position, ship.position).length()).toBeGreaterThan(31)
      expect(centre.length()).toBeLessThan(350)
    }
    camera(ship, 'cockpit', 1, 12, 0, 0)
    expect(view.fov).toBe(30)
    expect(view.position).toMatchObject(ship.position)
    expect(view.attitude).toMatchObject(ship.attitude)
    expect(ship).toEqual(original)
    ship.frameId = 'moon'
    expect(camera(ship, 'chase', 1, 51, 0, 0).frame).toBe(tree.frame('moon'))
    expect(() => camera(ship, 'chase', 0, 51, 0, 0)).toThrow(RangeError)
  })
})

describe('ordinary landing chase', () => {
  function approach(id: string, lat: number) {
    const tree = createEphemeris(sol)
    tree.sample(arrivalTime)
    const primary = tree.sources.find((s) => s.body.id === id)!
    const spin = new Quaternion()
    bodyRotation(primary.body, arrivalTime, spin)
    const axis = new Vector3(Math.cos(lat), 0, Math.sin(lat))
    const ground = flightGround(1)
    const relief = ground.height(primary.body, axis)
    const radial = axis.applyQuaternion(spin)
    const ship = circularStart(primary.body, arrivalTime, 8, 0, 0, 0)
    const { x, y, z, w } = new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), radial)
    Object.assign(ship.attitude, { x, y, z, w })
    const height = (gap: number) => {
      Object.assign(
        ship.position,
        radial.clone().multiplyScalar(primary.body.radius + relief + 8 + gap),
      )
      return {
        ...sample(0).session.flight,
        primary,
        ship,
        time: arrivalTime,
        altitude: relief + 8 + gap,
        ...(id !== 'earth' && { clearance: 8 + gap }),
      }
    }
    const flight = height(0)
    const camera = createCamera(tree, ship)
    const protect = createGroundCheck(ground)
    return { flight, camera, protect, height, radial, ground, spin, tree }
  }

  it('preserves a framed bearing through approach, deck layout and terrain clearance', () => {
    const { flight, camera, protect, height, tree } = approach('moon', 0.3)
    const target = { position: new Vector3(), velocity: new Vector3() }
    relativeState(tree.frame('earth'), flight.primary.frame, target)
    const frame = { id: 'earth', revision: 1 }
    const { ship } = flight
    const above = camera(ship, 'chase', 1.6, 51, 0, 0, frame, false, height(2600))
    const locked = new Quaternion().copy(above.attitude)
    for (const gap of [1200, 60, 0]) {
      const sample = height(gap)
      const pose = camera(ship, 'chase', 1.6, 51, 0, 0, frame, true, sample)
      protect(pose, sample)
      expect(pose.attitude).toEqual(locked)
    }
    const near = height(0)
    frame.revision++
    const posed = camera(ship, 'chase', 1.6, 51, 0, 0, frame, true, near)
    protect(posed, near)
    const direction = target.position.sub(posed.position).normalize()
    expect(direction.dot(new Vector3(0, 0, -1).applyQuaternion(posed.attitude))).toBeCloseTo(1, 9)
    expect(camera(ship, 'chase', 1.6, 51, 0, 0, undefined, true, near).keepDirection).toBe(false)
  })

  it.each([390 / 844, 1.07, 1.6, 2.16])(
    'keeps the four soles and antenna in the clear area at aspect %s',
    (aspect) => {
      for (const lat of [-Math.PI / 2, 0, Math.PI / 2]) {
        const { flight, camera, protect, radial, height } = approach('moon', lat)
        const { ship } = flight
        for (const gap of [0, 5, 34, 102])
          for (const yaw of [-2.1, 0, 1.7]) {
            const sample = height(gap)
            const before = structuredClone(ship)
            const pose = camera(ship, 'chase', aspect, 51, yaw, 0, undefined, true, sample)
            protect(pose, sample)
            const lens = new Quaternion().copy(pose.attitude).invert()
            const arm = new Vector3().subVectors(pose.position, ship.position)
            expect(arm.dot(radial)).toBeGreaterThan(2)
            const centre = arm.clone().negate().applyQuaternion(lens)
            const span = -2 * centre.z * Math.tan((pose.fov * Math.PI) / 360)
            expect(0.5 - centre.y / span).toBeCloseTo(aspect < 1 ? 0.385 : 0.46)
            expect(0.5 + centre.x / (span * aspect)).toBeCloseTo(
              aspect < 1 ? 0.5 : 0.5 + Math.min(0.09, 105 / (aspect * 844)),
            )
            for (const x of [-3, 3])
              for (const y of [-3, 3])
                for (const p of [
                  new Vector3(x, y, 8),
                  new Vector3(0, 0, -9),
                  new Vector3(3 * x, 1, 4),
                ]) {
                  p.applyQuaternion(ship.attitude).sub(arm).applyQuaternion(lens)
                  const edge = -2 * p.z * Math.tan((pose.fov * Math.PI) / 360)
                  const left = 0.5 + p.x / (edge * aspect)
                  const top = 0.5 - p.y / edge
                  expect(left).toBeGreaterThan(
                    aspect < 1 ? 0 : Math.min(0.36, 344 / (aspect * 844)),
                  )
                  expect(left).toBeLessThan(1)
                  expect(top).toBeGreaterThan(0.1)
                  expect(top).toBeLessThan(aspect < 1 ? 0.556 : 0.88)
                }
            expect(ship).toEqual(before)
          }
      }
    },
  )

  it.each(['earth', 'moon'])(
    'keeps photo orbits above the rotating floor and out of the hull on %s',
    (id) => {
      const { flight, camera, protect, spin, ground, radial } = approach(id, 0.16)
      const {
        ship,
        primary: { body },
      } = flight
      const base = camera(ship, 'chase', 1.6, 51, 0, 0, undefined, false, flight)
      const rig = photoRig(51)
      const inverse = spin.invert()
      for (const pitch of [0.5, 1.3, 1.7, 1.8]) {
        rig.lens.pitch = pitch
        const pose = rig.compose(base, ship.position)
        const before = new Vector3()
          .subVectors(ship.position, pose.position)
          .normalize()
          .applyQuaternion(new Quaternion().copy(pose.attitude).invert())
        protect(pose, flight)
        const arm = new Vector3().subVectors(ship.position, pose.position)
        const eye = new Vector3().copy(pose.position)
        expect(arm.length()).toBeGreaterThan(18)
        expect(
          eye.length() -
            body.radius -
            ground.height(body, eye.normalize().applyQuaternion(inverse)),
        ).toBeGreaterThan(1.99)
        expect(
          arm
            .normalize()
            .applyQuaternion(new Quaternion().copy(pose.attitude).invert())
            .distanceTo(before),
        ).toBeLessThan(1e-7)
      }
      const cockpit = camera(ship, 'cockpit', 1.6, 51, 0, 0, undefined, true, flight)
      expect(new Vector3().copy(cockpit.position).distanceTo(ship.position)).toBe(0)
      expect(new Vector3(0, 0, -1).applyQuaternion(cockpit.attitude).dot(radial)).toBeCloseTo(1)
    },
  )

  it('eases back to the existing inertial rig during a climb', () => {
    const {
      flight: { ship },
      camera,
      height,
    } = approach('earth', 0.12)
    let last: Quaternion | undefined
    for (let gap = 0; gap < 3000; gap += 3) {
      const pose = camera(ship, 'chase', 1.6, 51, 0, 0, undefined, false, height(gap))
      if (last) expect(last.angleTo(new Quaternion().copy(pose.attitude))).toBeLessThan(0.065)
      last = new Quaternion().copy(pose.attitude)
    }
    const orbit = structuredClone(camera(ship, 'chase', 1.6, 51, 0, 0))
    expect(
      structuredClone(camera(ship, 'chase', 1.6, 51, 0, 0, undefined, false, height(2997))),
    ).toEqual(orbit)
  })
})
