import { takeContact, type ContactControl } from '../earth-control'
import type { EarthFrame, OpenEarthSequence } from '../earth-link'
import type { AirborneGate, Crossing, GuideReturn } from '../earth-link/waypoints'
import { canAdvance, verifyPicture } from '../low-flight/publication'
import type { ReturnSample } from '../return-guidance'

type Eye = Parameters<typeof verifyPicture>[2]
export type Display = Readonly<{
  picture: ReturnSample | EarthFrame
  paused: boolean
  waiting: Crossing | null
  opening: boolean
  done: boolean
}>

// The caller transfers one unused gate. It retains no independent clock.
// A new display is required even when a pause leaves the physical pose alone.
export function createMission(
  bits: Uint8Array,
  source: AirborneGate,
  guideReturn: GuideReturn,
  open: OpenEarthSequence,
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  const guide = guideReturn(source)
  const lifetime = new AbortController()
  let contact: ContactControl | undefined
  let hidden = false
  let interrupted = false
  let opening = false
  let disposed = false
  let published = false
  let display: Display

  function replace() {
    published = false
    if (contact) {
      const { frame, paused } = contact.read()
      const done = frame.phase === 'refused' || frame.phase === 'away'
      display = Object.freeze({ picture: frame, paused, waiting: null, opening, done })
    } else {
      const picture = guide.sample()
      display = Object.freeze({
        picture,
        paused: picture.paused,
        waiting: guide.waiting(),
        opening,
        done: source.done,
      })
    }
  }
  function release() {
    try {
      contact?.dispose()
    } finally {
      try {
        guide.dispose()
      } finally {
        source.dispose()
      }
    }
  }
  function dispose() {
    if (disposed) return
    disposed = true
    published = false
    signal.removeEventListener('abort', dispose)
    lifetime.abort()
    // A delayed opener must retire its borrowed world before releasing the gate.
    if (!opening) release()
  }
  function current(shown: Display) {
    return !hidden && !disposed && shown === display
  }
  function publish(shown: Display, eye: Eye) {
    if (!current(shown) || opening) return false
    published = false
    const local = contact?.read()
    if (contact && local) {
      if (shown.picture !== local.frame || !contact.publish(local, eye)) return false
    } else {
      verifyPicture(undefined, shown.picture, eye, false)
      if (guide.sample() !== shown.picture) return false
    }
    published = current(shown)
    return published
  }
  // Before changing lens, revoke the old buttons even at a held tick.
  function withdraw(shown: Display) {
    if (!current(shown) || !published || opening) return false
    replace()
    return true
  }
  function setHidden(value: boolean) {
    if (disposed || value === hidden) return
    hidden = value
    if (contact) contact.setHidden(value)
    else if (opening) interrupted = true
    else guide.setHidden(value)
    replace()
  }

  async function land(shown: Display) {
    const gate = shown.picture
    if (
      !current(shown) ||
      !published ||
      opening ||
      contact ||
      shown.done ||
      shown.paused ||
      !('actions' in gate) ||
      gate.phase !== 'gate' ||
      gate !== guide.sample()
    )
      return false
    opening = true
    try {
      replace()
      contact = await takeContact(bits, source, gate, open, lifetime.signal)
      if (disposed) return false
      // Hiding and returning while the import was in flight must leave it paused.
      if (interrupted) {
        contact.setHidden(true)
        if (!hidden) contact.setHidden(false)
      }
      opening = false
      replace()
      return true
    } catch (error) {
      if (disposed) return false
      opening = false
      dispose()
      throw error
    } finally {
      if (opening && disposed) release()
    }
  }

  function send(action: string, shown: Display) {
    if (!current(shown) || shown.done) return false
    if (action === 'abort' && (opening || contact)) {
      dispose()
      return true
    }
    if (opening || (!published && action !== 'pause' && action !== 'abort')) return false
    let ok: boolean
    if (contact) {
      const page = contact.read()
      if (action === 'depart') ok = contact.depart(page)
      else if (action === 'pause' || action === 'resume')
        ok = contact.pause(page, action === 'pause')
      else return false
      // A refusal is a new endpoint even if no command or tick was accepted.
      if (contact.read() !== page) replace()
    } else {
      const picture = guide.sample()
      if (shown.picture !== picture || action === 'land' || action === 'depart') return false
      ok = guide.send(action, picture)
      if (guide.sample() !== picture) replace()
    }
    return ok
  }
  function step(limit: number, ms: number) {
    const phase = display.picture.phase
    if (
      !published ||
      hidden ||
      disposed ||
      opening ||
      display.waiting ||
      phase === 'supported' ||
      !canAdvance(phase, display.paused, display.done)
    )
      return 0
    published = false
    const count = (contact ?? guide).step(limit, ms)
    replace()
    return count
  }

  signal.addEventListener('abort', dispose, { once: true })
  try {
    replace()
  } catch (error) {
    dispose()
    throw error
  }
  return Object.freeze({
    read: () => display,
    publish,
    withdraw,
    setHidden,
    land,
    send,
    step,
    dispose,
  })
}
