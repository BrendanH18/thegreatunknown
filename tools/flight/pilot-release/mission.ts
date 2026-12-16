import type { AirFrame, AirFlight, AirPolicy, ReleaseSequence } from '../air-link'
import type { EarthFrame, OpenEarthSequence } from '../earth-link'
import { createMission as descent, type Display } from '../earth-pilot/mission'
import * as original from '../earth-display/control'
import { verifyPicture } from '../low-flight/publication'
import { airPictures, type FlightPicture } from './picture'

export { height, vertical } from '../earth-display/control'
type Hold = 'choice' | 'arming' | 'released' | 'underway' | 'finished' | 'stopped'
type Extension = Readonly<{
  picture: EarthFrame | FlightPicture
  paused: boolean
  mode: Hold
  policy: AirPolicy | null
  done: boolean
  opening: false
  waiting: null
}>
type Page = Display | Extension
type Eye = Parameters<typeof verifyPicture>[2]

export function phase(p: Page) {
  if (!('mode' in p)) return original.phase(p)
  if (p.paused && !p.done) return 'paused'
  return p.mode === 'underway' ? p.policy! : p.mode
}
export function advancing(p: Page) {
  if (!('mode' in p)) return original.advancing(p)
  return !p.paused && !p.done && p.mode !== 'choice'
}
export function choices(p: Page, pending: boolean): readonly string[] {
  if (!('mode' in p)) return original.choices(p, pending)
  if (p.done) return []
  if (p.paused) return pending ? ['abort'] : ['resume', 'abort']
  if (p.mode === 'choice') return pending ? ['abort'] : ['ascent', 'coast', 'abort']
  return ['pause', 'abort']
}

function release(sequence: Awaited<ReturnType<OpenEarthSequence>>): sequence is ReleaseSequence {
  return 'transfer' in sequence && typeof sequence.transfer === 'function'
}

// One mission, one on-demand import. The original pilot still owns landing,
// support and all 88 departure ticks. Retain its signal until the air owner
// retires. Neither an earlier Depart nor an exit alone authorizes a policy.
export function createMission(...[bits, source, guide, open, signal]: Parameters<typeof descent>) {
  let sequence: ReleaseSequence | undefined
  let exit: EarthFrame | undefined
  let screen: Extension | undefined
  let pilot: AirFlight | undefined
  let render: ReturnType<typeof airPictures> | undefined
  let ready = false,
    hidden = false,
    disposed = false,
    busy = false
  const mission = descent(
    bits,
    source,
    guide,
    async (...args) => {
      const local = await open(...args)
      if (!release(local)) {
        local.dispose()
        throw Error('Missing release owner')
      }
      sequence = local
      return local
    },
    signal,
  )

  function replace(
    picture: Extension['picture'],
    mode: Hold,
    policy: AirPolicy | null,
    paused = false,
  ) {
    ready = false
    screen = Object.freeze({
      picture,
      mode,
      policy,
      paused,
      opening: false,
      waiting: null,
      done: mode === 'finished' || mode === 'stopped',
    })
  }
  function read(): Page {
    return screen ?? mission.read()
  }
  function current(p: Page) {
    return !disposed && !hidden && !busy && read() === p
  }
  function dispose() {
    if (disposed) return
    disposed = true
    ready = false
    signal.removeEventListener('abort', dispose)
    try {
      pilot?.dispose()
    } finally {
      mission.dispose()
    }
  }
  function publish(p: Page, eye: Eye) {
    if (!current(p)) return false
    if (!('mode' in p)) return mission.publish(p, eye)
    ready = false
    verifyPicture(undefined, p.picture, eye, false)
    if (!current(p)) return false
    if (p.mode === 'choice' || p.mode === 'arming') {
      const base = mission.read()
      if (p.picture !== exit || base.picture !== exit || !mission.publish(base, eye)) return false
    }
    if (p.picture.phase === 'airborne' && pilot?.sample() !== p.picture.accepted) return false
    ready = current(p)
    return ready
  }
  function freeze(p: Extension, paused: boolean) {
    // A camera change or a pause before the grant cancels a pending choice.
    const cancel = p.mode === 'arming'
    replace(p.picture, cancel ? 'choice' : p.mode, cancel ? null : p.policy, paused)
  }
  function withdraw(p: Page) {
    if (!current(p)) return false
    if (!('mode' in p)) return mission.withdraw(p)
    if (!ready) return false
    if ((p.mode === 'choice' || p.mode === 'arming') && !mission.withdraw(mission.read()))
      return false
    freeze(p, p.paused)
    return true
  }
  function setHidden(next: boolean) {
    if (disposed || hidden === next) return
    hidden = next
    if (busy) return dispose()
    if (!screen || screen.mode === 'choice' || screen.mode === 'arming') mission.setHidden(next)
    if (screen) freeze(screen, !screen.done)
  }
  function send(action: string, p: Page) {
    if (!current(p)) return false
    if (!('mode' in p)) return mission.send(action, p)
    if (!choices(p, !ready).includes(action)) return false
    if (action === 'abort') dispose()
    else if (action === 'pause' || action === 'resume') freeze(p, action === 'pause')
    else if ((action === 'ascent' || action === 'coast') && p.mode === 'choice' && ready) {
      replace(p.picture, 'arming', action)
    } else return false
    return true
  }
  function admissible(prev: Extension['picture'], s: AirFrame, policy: AirPolicy) {
    if (
      !exit ||
      s.policy !== policy ||
      s.generation !== exit.generation ||
      s.steps < 1 ||
      s.steps > 60 ||
      s.tick !== prev.tick + 1 ||
      s.tick !== exit.tick + s.steps ||
      !Number.isSafeInteger(s.tick) ||
      !(Math.abs(s.time - exit.time - s.steps / 60) < 4e-9) ||
      s.ship.frameId !== 'earth' ||
      s.ship.landed ||
      !Number.isFinite(s.ship.fuel) ||
      s.ship.fuel < 1000
    )
      return false
    return policy === 'ascent' ? s.ship.fuel < prev.fuel : s.ship.fuel === prev.fuel
  }
  function handover(p: Extension, policy: AirPolicy) {
    if (p.picture !== exit || !exit || !sequence || sequence.sample() !== exit) return
    const granted = sequence.transfer(exit, policy)
    if (!granted) return
    if (
      disposed ||
      hidden ||
      granted.exit !== exit ||
      granted.policy !== policy ||
      granted.sample() !== undefined
    ) {
      granted.dispose()
      return
    }
    pilot = granted
    render = airPictures(bits)
    replace(exit, 'released', policy)
    return true
  }
  function step(limit: number, ms: number) {
    if (disposed || hidden || busy) return 0
    if (!screen) {
      const count = mission.step(limit, ms)
      const p = mission.read()
      if (p.done && p.picture.phase === 'away' && 'contact' in p.picture) {
        exit = p.picture
        replace(exit, 'choice', null, p.paused)
      }
      return count
    }
    if (
      !ready ||
      !advancing(screen) ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 64 ||
      !(ms > 0 && ms <= 8)
    )
      return 0
    const p = screen
    const policy = p.policy!
    ready = false
    busy = true
    try {
      if (p.mode === 'arming') {
        if (!handover(p, policy)) replace(p.picture, 'stopped', policy)
        return 0
      }
      // Present every accepted airborne step, even during rehearsal.
      if (pilot && render && pilot.step()) {
        const accepted = pilot.sample()
        if (!disposed && accepted && admissible(p.picture, accepted, policy)) {
          const picture = render(accepted)
          replace(picture, accepted.steps === 60 ? 'finished' : 'underway', policy)
          return 1
        }
      }
      pilot?.dispose()
      replace(p.picture, 'stopped', policy)
      return 0
    } finally {
      busy = false
    }
  }
  async function land(p: Page) {
    if (!current(p) || 'mode' in p) return false
    return mission.land(p)
  }
  signal.addEventListener('abort', dispose, { once: true })
  return Object.freeze({ read, publish, withdraw, setHidden, send, land, step, dispose })
}
