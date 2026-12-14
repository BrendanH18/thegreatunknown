import { Quaternion, Vector3 } from 'three/webgpu'
import { createLoop } from '../../src/core'
import type { CameraPose, Session, StepResult } from '../../src/core/contracts'
import { arrive, createCamera } from '../../src/flight/arrival'
import { createPresentation } from '../../src/flight/presentation'
import { createEphemeris, createOrbitStepper } from '../../src/physics'
import { surface } from '../../src/planet'
import { sample } from '../../src/render/precision/route'
import { solarSystem } from '../../src/universe'

// The target follows an analytical two-body orbit. The camera follows
// the numerical ship. A stale tick displaces the target by up to 128 m.
export function orbit(
  aspect: number,
  preset: 'low' | 'medium',
  draw: (
    session: Session,
    pose: CameraPose,
    x: number,
    y: number,
    dt: number,
    stats: object,
  ) => void,
) {
  const system = solarSystem()
  const sim = createOrbitStepper(system, surface)
  const reference = createEphemeris(system)
  const tree = sim.presentation
  const primary = tree.sources.find((s) => s.body.id === 'earth')!
  const { ship, time } = arrive(primary.body, false)
  const track = createPresentation(tree, ship, time, () => {
    throw new Error('Unexpected rails')
  })
  const camera = createCamera(tree, ship)
  const initial = camera(ship, 'chase', aspect, 51, 0, 0)
  const p0 = new Vector3().copy(ship.position)
  const v0 = new Vector3().copy(ship.velocity)
  const n = v0.length() / p0.length()
  const shift = new Vector3().copy(initial.position).sub(p0)
  const attitude = new Quaternion().copy(initial.attitude)
  const { session } = sample(400000)
  const plate = session.flight.sources[2]!
  const result: StepResult = { seconds: 0, frameId: 'earth', rails: false, reason: 'normal' }
  const coast = {
    active: false,
    accelerationAt: () => {
      throw new Error('Unexpected thrust')
    },
  }
  let tick = 0,
    ms = 0
  const loop = createLoop({
    step(dt) {
      sim.advance(ship, 'earth', coast, time + tick / 60, dt, false, result)
      if (
        result.seconds !== dt ||
        result.rails ||
        result.reason !== 'normal' ||
        result.frameId !== 'earth'
      )
        throw new Error('Short coast')
      track.push(ship, time + ++tick / 60, false)
    },
    render(alpha, dt) {
      const elapsed = Math.max(0, ms / 1000 - 1 / 60)
      const view = track.sample(alpha)
      const pose = { ...camera(view.ship, 'chase', aspect, 51, 0, 0) }
      const expected = p0
        .clone()
        .multiplyScalar(Math.cos(n * elapsed))
        .addScaledVector(v0, Math.sin(n * elapsed) / n)
      const positionError = expected.distanceTo(view.ship.position)
      // Independent epoch, with the target parented to the Sun across
      // the 1 AU offset and the camera switching parent mid-flight.
      reference.sample(time + elapsed)
      const x = -0.6 + 0.15 * Math.sin(elapsed * 13),
        y = 1.22
      const position = new Vector3(x, y, -4)
        .applyQuaternion(attitude)
        .add(shift)
        .add(expected)
        .add(reference.frame('earth').position)
      const frame = { ...plate.frame, position, parent: tree.frame('sun') }
      const body = { ...plate.body, parentId: 'sun', pole: { x: 0, y: 0, z: 1 } }
      if (ms >= 200 && ms < 400) {
        pose.frame = tree.frame('sun')
        pose.position = new Vector3().copy(primary.frame.position).add(pose.position)
      }
      const sources = [...tree.sources, { ...plate, frame, body }]
      const flight = { ...session.flight, ...view, sources, primary, paused: false }
      const settings = { ...session.settings, preset, fov: 51 }
      draw({ ...session, flight, settings, view: 'chase' }, pose, x, y, dt, {
        ms,
        tick,
        alpha,
        positionError,
        timeError: Math.abs(view.time - (time + elapsed)),
      })
    },
  })
  return {
    frame(now: number) {
      ms = now
      loop.tick(ms)
    },
    dispose() {
      loop.dispose()
      sim.dispose()
    },
  }
}
