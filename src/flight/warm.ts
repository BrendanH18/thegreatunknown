import type { CameraPose, Session } from '../core/contracts'

// Constructed once, while the canvas is hidden. The pilot, the HUD and
// the sound mix must only ever see the unmodified coast.
export function plumePreview(session: Session): Session {
  const controls = { ...session.flight.controls, throttle: 1 }
  return { ...session, flight: { ...session.flight, controls } }
}

// The HUD and forecast can change independently of a frozen scene. Compare
// scalars because pose and flight objects are reused and mutated in place.
export function createBackdrop() {
  let held = false
  let skipped = 0
  let time = NaN
  let preset: Session['settings']['preset'] | undefined
  let view: Session['view'] | undefined
  let panel: Session['panel'] | undefined
  let target: string | undefined
  let fov = 0
  let x = 0
  let y = 0
  let z = 0
  let w = 0
  let fuel = 0
  let thrust = 0
  return {
    skip(session: Session, game: boolean, changed: boolean, pose: CameraPose) {
      const flight = session.flight
      if (!game || !flight.paused) {
        held = false
        return false
      }
      const q = pose.attitude
      const id = flight.target?.body.id
      if (
        held &&
        !changed &&
        view === session.view &&
        panel === session.panel &&
        target === id &&
        time === flight.time &&
        fuel === flight.ship.fuel &&
        thrust === flight.controls.throttle &&
        preset === session.settings.preset &&
        fov === pose.fov &&
        x === q.x &&
        y === q.y &&
        z === q.z &&
        w === q.w
      ) {
        skipped++
        return true
      }
      held = true
      view = session.view
      panel = session.panel
      target = id
      time = flight.time
      fuel = flight.ship.fuel
      thrust = flight.controls.throttle
      preset = session.settings.preset
      fov = pose.fov
      x = q.x
      y = q.y
      z = q.z
      w = q.w
      return false
    },
    stats: () => ({ held, skipped }),
  }
}
