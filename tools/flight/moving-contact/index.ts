import type { EarthFrame, EarthSequence, OpenEarthSequence } from '../earth-link'
import type { createOrbit } from '../flying-return'
import type { ReturnSample } from '../return-guidance'
import { check, same } from '../earth-support/rig'

export type Session = ReturnType<ReturnType<typeof createOrbit>['claim']>
const spent = new WeakSet<object>()
const registered = new WeakSet<Session>()

// Call immediately on root.claim, before publishing Begin. Only the trusted
// transfer has the original receiver here. Never register a UI payload.
export function register(session: Session) {
  const { guide, owner } = session
  const ready = guide.sample()
  check(
    Object.isFrozen(session) &&
      Object.isFrozen(guide) &&
      Object.isFrozen(owner) &&
      ready.phase === 'ready' &&
      same(ready, owner.sample()) &&
      !spent.has(guide) &&
      !spent.has(owner) &&
      !spent.has(owner.sample),
    'Invalid receiver',
  )
  for (const key of [guide, owner, owner.sample]) spent.add(key)
  registered.add(session)
}

// Internal receiver. The caller owns the verified module, the session and
// its lifetime signal. A detached ReturnSample alone never acquires contact.
export async function claimGate(
  session: Session,
  shown: ReturnSample,
  bits: Uint8Array,
  signal: AbortSignal,
  open: OpenEarthSequence,
): Promise<EarthSequence> {
  const { guide, owner } = session
  const current = () =>
    !signal.aborted &&
    session.owner === owner &&
    session.guide === guide &&
    guide.sample() === shown &&
    same(owner.sample(), shown)
  check(
    registered.delete(session) &&
      shown.phase === 'gate' &&
      !shown.paused &&
      Object.isFrozen(shown) &&
      current(),
    'Unpublished gate',
  )
  const mask = new Uint8Array(bits)
  const local = await open(mask, owner, shown, signal)
  let closed = false
  function dispose() {
    if (closed) return
    closed = true
    signal.removeEventListener('abort', dispose)
    local.dispose()
  }
  function live() {
    try {
      if (!closed && current()) return true
    } catch {
      // A retired source may throw on read. Never step its borrowed world.
    }
    dispose()
    return false
  }
  try {
    signal.addEventListener('abort', dispose, { once: true })
    check(
      live() && bits.length === mask.length && mask.every((b, i) => bits[i] === b),
      'Withdrawn gate',
    )
    const first = local.sample()
    check(
      first.generation === owner.generation &&
        first.phase === 'descent' &&
        first.contact.ticks === 0 &&
        first.tick === shown.tick &&
        first.time === shown.time &&
        first.elapsed === shown.elapsed &&
        same(first.ship, shown.ship) &&
        same(first.shield, shown.shield) &&
        same(first.controls, shown.controls) &&
        same(first.air, shown.air),
      'Changed opening',
    )
    let published: EarthFrame | undefined
    return Object.freeze({
      sample() {
        live()
        published = local.sample()
        return published
      },
      step() {
        if (
          !live() ||
          !published ||
          published.phase === 'supported' ||
          published.phase === 'refused' ||
          published.phase === 'away'
        )
          return false
        const before = published
        published = undefined
        const moved = local.step()
        const after = local.sample()
        if (
          after.tick !== before.tick + Number(moved) ||
          after.contact.ticks !== after.tick - shown.tick ||
          after.time !== shown.time + after.contact.ticks / 60
        ) {
          dispose()
          throw Error('Unverifiable C3406 receipt')
        }
        return moved
      },
      depart(view: EarthFrame) {
        if (
          !live() ||
          !published ||
          published !== view ||
          view.phase !== 'supported' ||
          view !== local.sample()
        )
          return false
        published = undefined
        return local.depart(view)
      },
      dispose,
    })
  } catch (error) {
    dispose()
    throw error
  }
}
