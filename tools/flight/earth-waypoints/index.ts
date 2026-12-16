import { arrivalTime } from '../../../src/flight/arrival'
import type { Crossing, GuideReturn, Waypoints } from '../earth-link/waypoints'
import { check, same } from '../earth-support/rig'

const altitude = { brake: 110000, approach: 6600 }
const claimed = new WeakSet<object>()

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) freeze(item)
    Object.freeze(value)
  }
  return value
}

// The root owns the flight. Borrow only a fresh C2606 session and never
// substitute a sample, a reconstructed owner or a second clock for it.
export const guideReturn: GuideReturn = (source) => {
  const { owner, sample, step, send, setHidden } = source
  const keys = [source, owner, sample, step, send, setHidden]
  check(
    Object.isFrozen(source) &&
      Object.isFrozen(owner) &&
      owner.sample === sample &&
      Number.isSafeInteger(owner.generation) &&
      owner.generation > 0 &&
      [sample, step, send, setHidden].every((k) => typeof k === 'function') &&
      keys.every((k) => !claimed.has(k)),
    'Expected an unused Earth owner',
  )
  for (const k of keys) claimed.add(k)
  const generation = owner.generation
  let shown = freeze(sample())
  check(
    !source.done &&
      shown.phase === 'ready' &&
      !shown.paused &&
      shown.tick === 0 &&
      shown.time === arrivalTime &&
      Math.abs(shown.altitude - 400000) < 1e-7 &&
      shown.bodyId === 'earth' &&
      shown.ship.frameId === 'earth' &&
      !shown.ship.landed &&
      shown.ship.fuel === 18000 &&
      shown.fuel === shown.ship.fuel &&
      same(shown.actions, ['begin', 'abort']) &&
      same(shown, sample()),
    'Expected the opening picture',
  )
  let hidden = false,
    busy = false,
    closed = false
  let pending: Crossing | null = null
  function live() {
    if (closed || busy) return false
    busy = true
    try {
      if (
        source.owner !== owner ||
        owner.generation !== generation ||
        owner.sample !== sample ||
        source.sample !== sample ||
        source.step !== step ||
        source.send !== send ||
        source.setHidden !== setHidden ||
        !same(shown, sample())
      )
        closed = true
      return !closed
    } finally {
      busy = false
    }
  }
  function refresh(interrupted = false) {
    const current = sample()
    if (interrupted || !same(shown, current)) shown = freeze(current)
  }
  function transaction<T>(fn: () => T) {
    busy = true
    try {
      return fn()
    } catch (error) {
      closed = true
      throw error
    } finally {
      busy = false
    }
  }
  const guide: Waypoints = {
    sample() {
      check(live(), 'Inactive Earth guide')
      return shown
    },
    waiting() {
      return live() ? pending : null
    },
    step(limit, ms) {
      if (!(
        Number.isInteger(limit) &&
        limit > 0 &&
        limit <= 64 &&
        Number.isFinite(ms) &&
        ms > 0 &&
        ms <= 8
      ))
        throw RangeError('slice')
      if (!live() || hidden || pending || shown.paused || source.done) return 0
      return transaction(() => {
        let last = shown
        const n = step(limit, ms, (x) => {
          check(x.tick === last.tick + 1 && !pending, 'Unexpected progress')
          const w = x.window
          if (
            w &&
            last.altitude > altitude[w.action] &&
            x.altitude <= altitude[w.action] &&
            x.altitude > w.expiresAtOrBelow
          ) {
            check(send('pause'), 'Pause unavailable')
            pending = w.action
          }
          last = x
        })
        // Read back the original pause flag, phase, actions and notice.
        // A zero-tick planning refusal can also change the visible answer.
        const before = shown.tick
        refresh()
        check(
          shown.tick === before + n && last.tick === shown.tick && (!pending || shown.paused),
          'Clock mismatch',
        )
        return n
      })
    },
    send(action, picture) {
      if (!live() || hidden || source.done || picture !== shown) return false
      const crossing = pending
      if (
        crossing
          ? action !== crossing && action !== 'abort'
          : action === 'brake' || action === 'approach' || !shown.actions.includes(action)
      )
        return false
      return transaction(() => {
        // One synchronous pilot choice. Nothing steps or becomes visible
        // between the stock resume and the selected flight command.
        if (crossing && action === crossing) {
          check(
            shown.paused &&
              shown.window?.action === crossing &&
              shown.altitude > shown.window.expiresAtOrBelow &&
              send('resume'),
            'Expired hold',
          )
        }
        const ok = send(action)
        if (crossing) {
          check(ok, 'Crossing rejected')
          pending = null
        }
        refresh()
        check(picture.tick === shown.tick && picture.time === shown.time, 'Command advanced')
        return ok
      })
    },
    setHidden(value) {
      if (typeof value !== 'boolean' || !live() || hidden === value) return
      transaction(() => {
        hidden = value
        setHidden(hidden)
        refresh(true)
      })
    },
    dispose() {
      if (!busy) closed = true
    },
  }
  return Object.freeze(guide)
}

export const guideHeld = (
  source: Parameters<GuideReturn>[0],
  expected: ReturnType<typeof source.sample>,
): Waypoints => {
  const { owner, sample, step, send, setHidden } = source
  const keys = [source, owner, sample, step, send, setHidden]
  check(
    Object.isFrozen(source) &&
      Object.isFrozen(owner) &&
      owner.sample === sample &&
      Number.isSafeInteger(owner.generation) &&
      owner.generation > 0 &&
      [sample, step, send, setHidden].every((k) => typeof k === 'function') &&
      keys.every((k) => !claimed.has(k)),
    'Expected an unused Earth owner',
  )
  for (const k of keys) claimed.add(k)
  const generation = owner.generation
  let shown = freeze(sample())
  check(
    !source.done &&
      shown.phase === 'ready' &&
      !shown.paused &&
      same(shown, expected) &&
      shown.bodyId === 'earth' &&
      shown.ship.frameId === 'earth' &&
      !shown.ship.landed &&
      shown.fuel === shown.ship.fuel &&
      same(shown.actions, ['begin', 'abort']) &&
      same(shown, sample()),
    'Expected the opening picture',
  )
  let hidden = false,
    busy = false,
    closed = false
  let pending: Crossing | null = null
  function live() {
    if (closed || busy) return false
    busy = true
    try {
      if (
        source.owner !== owner ||
        owner.generation !== generation ||
        owner.sample !== sample ||
        source.sample !== sample ||
        source.step !== step ||
        source.send !== send ||
        source.setHidden !== setHidden ||
        !same(shown, sample())
      )
        closed = true
      return !closed
    } finally {
      busy = false
    }
  }
  function refresh(interrupted = false) {
    const current = sample()
    if (interrupted || !same(shown, current)) shown = freeze(current)
  }
  function transaction<T>(fn: () => T) {
    busy = true
    try {
      return fn()
    } catch (error) {
      closed = true
      throw error
    } finally {
      busy = false
    }
  }
  const guide: Waypoints = {
    sample() {
      check(live(), 'Inactive Earth guide')
      return shown
    },
    waiting() {
      return live() ? pending : null
    },
    step(limit, ms) {
      if (!(
        Number.isInteger(limit) &&
        limit > 0 &&
        limit <= 64 &&
        Number.isFinite(ms) &&
        ms > 0 &&
        ms <= 8
      ))
        throw RangeError('slice')
      if (!live() || hidden || pending || shown.paused || source.done) return 0
      return transaction(() => {
        let last = shown
        const n = step(limit, ms, (x) => {
          check(x.tick === last.tick + 1 && !pending, 'Unexpected progress')
          const w = x.window
          if (
            w &&
            last.altitude > altitude[w.action] &&
            x.altitude <= altitude[w.action] &&
            x.altitude > w.expiresAtOrBelow
          ) {
            check(send('pause'), 'Pause unavailable')
            pending = w.action
          }
          last = x
        })
        // Read back the original pause flag, phase, actions and notice.
        // A zero-tick planning refusal can also change the visible answer.
        const before = shown.tick
        refresh()
        check(
          shown.tick === before + n && last.tick === shown.tick && (!pending || shown.paused),
          'Clock mismatch',
        )
        return n
      })
    },
    send(action, picture) {
      if (!live() || hidden || source.done || picture !== shown) return false
      const crossing = pending
      if (
        crossing
          ? action !== crossing && action !== 'abort'
          : action === 'brake' || action === 'approach' || !shown.actions.includes(action)
      )
        return false
      return transaction(() => {
        // One synchronous pilot choice. Nothing steps or becomes visible
        // between the stock resume and the selected flight command.
        if (crossing && action === crossing) {
          check(
            shown.paused &&
              shown.window?.action === crossing &&
              shown.altitude > shown.window.expiresAtOrBelow &&
              send('resume'),
            'Expired hold',
          )
        }
        const ok = send(action)
        if (crossing) {
          check(ok, 'Crossing rejected')
          pending = null
        }
        refresh()
        check(picture.tick === shown.tick && picture.time === shown.time, 'Command advanced')
        return ok
      })
    },
    setHidden(value) {
      if (typeof value !== 'boolean' || !live() || hidden === value) return
      transaction(() => {
        hidden = value
        setHidden(hidden)
        refresh(true)
      })
    },
    dispose() {
      if (!busy) closed = true
    },
  }
  return Object.freeze(guide)
}
