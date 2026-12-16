import type { EarthFrame, EarthSequence, OpenEarthSequence } from '../earth-link'
import type { AirborneGate } from '../earth-link/waypoints'
import type { ReturnSample } from '../return-guidance'
import { check, same } from '../earth-support/rig'
import { verifyPicture } from '../low-flight/publication'

type View = Parameters<typeof verifyPicture>[2]
type Page = Readonly<{ frame: EarthFrame; paused: boolean }>

const claimed = new WeakSet<AirborneGate['owner']>()

// The root calls this once, after Land on a published gate. It owns the
// abort signal during preparation and keeps the original source frozen.
export async function takeContact(
  bits: Uint8Array,
  source: AirborneGate,
  gate: ReturnSample,
  open: OpenEarthSequence,
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  const { owner } = source
  check(!claimed.has(owner) && gate.phase === 'gate' && !gate.paused, 'Unavailable gate')
  check(!source.done && same(gate, owner.sample()), 'Stale gate')
  const accepted = structuredClone(gate)
  claimed.add(owner)
  const sequence = await open(bits, owner, gate, signal)
  try {
    signal.throwIfAborted()
    check(!source.done && same(accepted, gate) && same(accepted, owner.sample()), 'Gate moved')
    const first = sequence.sample()
    check(
      first.phase === 'descent' && first.contact.ticks === 0 && first.contact.time === gate.time,
      'Wrong opening',
    )
    for (const key of Object.keys(accepted))
      if (key !== 'phase' && Object.hasOwn(first, key))
        check(same(Reflect.get(first, key), Reflect.get(accepted, key)), 'Opening mismatch')
    check(
      first.tick === accepted.tick &&
        first.time === accepted.time &&
        same(first.ship, accepted.ship) &&
        same(first.shield, accepted.shield) &&
        same(first.controls, accepted.controls) &&
        same(first.air, accepted.air),
      'Incomplete opening',
    )
    check(first.generation === owner.generation && first === sequence.sample(), 'Wrong owner')
    signal.throwIfAborted()
    return present(sequence, first, signal)
  } catch (error) {
    sequence.dispose()
    throw error
  }
}

// The publication is also a capability for this presentation. A visibility
// change or pause invalidates it even if the numerical endpoint is identical.
function present(sequence: EarthSequence, first: EarthFrame, signal: AbortSignal) {
  let page: Page = Object.freeze({ frame: first, paused: false })
  let visible = true
  let ready = false
  let disposed = false
  let busy = false
  const active = () => !disposed && !signal.aborted && visible && !busy
  function replace(frame: EarthFrame, paused: boolean) {
    ready = false
    page = Object.freeze({ frame, paused })
  }
  function dispose() {
    if (disposed) return
    disposed = true
    signal.removeEventListener('abort', dispose)
    sequence.dispose()
  }
  signal.addEventListener('abort', dispose, { once: true })

  function advance(arming: boolean) {
    const before = page.frame
    busy = true
    try {
      const ok = arming ? sequence.depart(before) : sequence.step()
      const after = sequence.sample()
      if (disposed) return false
      const n = before.contact.ticks + Number(ok && !arming)
      check(
        after.generation === first.generation &&
          after.contact.ticks === n &&
          after.tick === first.tick + n &&
          after.time === first.time + n / 60 &&
          after.contact.time === after.time,
        'Mismatched local endpoint',
      )
      if (arming || !ok) {
        for (const key of Object.keys(before)) {
          if (!['phase', 'reason', 'departure', 'permitted'].includes(key))
            check(same(Reflect.get(before, key), Reflect.get(after, key)), 'Unpaid motion')
        }
        if (ok) check(after.phase === 'departing', 'Departure not armed')
        else check(after.phase === 'refused', 'Missing refusal')
      }
      replace(after, page.paused)
      return ok
    } catch (error) {
      dispose()
      throw error
    } finally {
      busy = false
    }
  }

  return Object.freeze({
    read: () => page,
    publish(shown: Page, eye: View) {
      if (!active() || shown !== page) return false
      ready = false
      verifyPicture(undefined, shown.frame, eye, false)
      if (!active() || shown !== page || sequence.sample() !== page.frame) return false
      ready = true
      return true
    },
    setHidden(hidden: boolean) {
      if (disposed || visible === !hidden) return
      visible = !hidden
      replace(page.frame, true)
    },
    pause(shown: Page, value: boolean) {
      if (!active() || shown !== page || value === page.paused || (!value && !ready)) return false
      replace(page.frame, value)
      return true
    },
    depart(shown: Page) {
      if (!active() || !ready || page.paused || shown !== page || !page.frame.departure)
        return false
      return advance(true)
    },
    step(limit: number, ms: number) {
      if (!(Number.isInteger(limit) && limit > 0 && limit <= 64 && ms > 0 && ms <= 8))
        throw RangeError('slice')
      if (!active() || !ready || page.paused) return 0
      const start = performance.now()
      let count = 0
      while (count < limit && active() && !page.paused) {
        const phase = page.frame.phase
        if (phase !== 'descent' && phase !== 'settling' && phase !== 'departing') break
        if (!advance(false)) break
        count++
        if (page.frame.phase !== phase || performance.now() - start >= ms) break
      }
      return count
    },
    dispose,
  })
}

export type ContactControl = Awaited<ReturnType<typeof takeContact>>
