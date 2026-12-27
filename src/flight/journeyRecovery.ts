import type {
  Action,
  DamagedSlot,
  FlightRecord,
  PreservedPage,
  RecoveryTicket,
  SaveTrajectory,
  SlotHeader,
} from '../core/contracts'
import type { Passage } from './journey'

export class ReviewChanged extends Error {}

// A paused menu owns at most one offer or one page. The audience sees a
// fingerprint, never a ticket, a high-water revision or an archive handle.
export function journeyRecovery(
  { archive, openStored, voyage, progress }: Passage,
  checkpoint: () => { record: FlightRecord; approach: SaveTrajectory },
) {
  const { mode } = voyage.authority
  let damaged: DamagedSlot | undefined
  let review: { ticket: RecoveryTicket; time: number } | undefined
  let page: PreservedPage | undefined
  let consumed = false
  function retire() {
    review?.ticket.dispose()
    review = undefined
    page = undefined
  }
  function clear() {
    retire()
    damaged = undefined
    consumed = false
  }
  async function inspect(signal: AbortSignal): Promise<SlotHeader | undefined> {
    clear()
    let result = await archive.assessSlot(mode, openStored, signal)
    signal.throwIfAborted()
    if (result.kind === 'conflict') result = await archive.assessSlot(mode, openStored, signal)
    signal.throwIfAborted()
    switch (result.kind) {
      case 'damaged':
        // A blocked burn or an invalid checkpoint must never solicit replacement.
        checkpoint()
        damaged = result
        return
      case 'missing': {
        const empty = await archive.inspect(mode, signal)
        return empty.revision === 0 ? empty : undefined
      }
      case 'healthy':
        return result.header
      case 'unverified': {
        // The preservation format is smaller than the ordinary save format.
        // Only a complete, independently verified normal read can restore
        // normal access. It can never supply evidence for recovery.
        const expected = await archive.inspect(mode, signal)
        if (expected.seed === null) return
        const world = await openStored(mode, expected.seed, signal)
        try {
          const saved = await archive.read(expected, world.authority, signal)
          if (!saved) return
          const current = await archive.inspect(mode, signal)
          if (
            current.revision === expected.revision &&
            current.seed === expected.seed &&
            current.time === expected.time
          )
            return expected
        } finally {
          world.dispose()
        }
      }
    }
  }

  async function prepare(requested: string, signal: AbortSignal) {
    const expected = damaged
    if (!expected || requested !== mode || review || page || document.hidden)
      throw new ReviewChanged()
    const time = checkpoint().record.voyage.snapshot.time
    // A previous confirmation or cancellation consumes the archive's
    // assessment. Compare a new assessment with the one shown in this menu.
    if (consumed) {
      const next = await archive.assessSlot(mode, openStored, signal)
      signal.throwIfAborted()
      if (
        next.kind !== 'damaged' ||
        next.generation !== expected.generation ||
        next.offer.fingerprint !== expected.offer.fingerprint ||
        next.offer.bytes !== expected.offer.bytes
      )
        throw new ReviewChanged()
    }
    const result = await archive.reviewSlot(expected, openStored, signal)
    if (result.kind !== 'ready') throw new ReviewChanged()
    const { ticket } = result
    try {
      signal.throwIfAborted()
      if (
        document.hidden ||
        damaged !== expected ||
        ticket.offer.mode !== mode ||
        ticket.offer.fingerprint !== expected.offer.fingerprint ||
        ticket.offer.bytes !== expected.offer.bytes
      )
        throw new ReviewChanged()
      consumed = true
      review = { ticket, time }
    } catch (error) {
      ticket.dispose()
      throw error
    }
  }
  async function replace(a: Extract<Action, { type: 'recoverVoyage' }>, signal: AbortSignal) {
    const held = review
    review = undefined
    if (!held) throw new ReviewChanged()
    try {
      if (document.hidden || mode !== a.mode || a.fingerprint !== held.ticket.offer.fingerprint)
        throw new ReviewChanged()
      const { record, approach } = checkpoint()
      if (record.voyage.snapshot.time !== held.time) throw new ReviewChanged()
      // Never turn a durable commit into an apparent failure on late abort.
      const saved = await held.ticket.replace(record, voyage.authority, signal, {
        approach,
        ...(approach && progress?.launch && { launch: progress.launch }),
      })
      damaged = undefined
      return saved
    } finally {
      held.ticket.dispose()
    }
  }
  async function list(a: Extract<Action, { type: 'listPreserved' }>, signal: AbortSignal) {
    const current = page
    retire()
    if (a.after !== null && (current?.mode !== a.mode || current.next !== a.after))
      throw new ReviewChanged()
    const next = await archive.listPreserved(a.mode, a.after, signal)
    signal.throwIfAborted()
    if (document.hidden || next.mode !== a.mode) throw new ReviewChanged()
    page = next
  }
  async function original(a: Extract<Action, { type: 'exportPreserved' }>, signal: AbortSignal) {
    const current = page
    page = undefined
    if (current?.mode !== a.mode || !current.fingerprints.includes(a.fingerprint))
      throw new ReviewChanged()
    const blob = await archive.exportPreserved(a.mode, a.fingerprint, signal)
    signal.throwIfAborted()
    if (document.hidden || !blob) throw new ReviewChanged()
    page = current
    return blob
  }
  return {
    inspect,
    prepare,
    replace,
    list,
    original,
    retire,
    clear,
    sample(busy: boolean) {
      return {
        canListPreserved: true,
        canRecover: !!damaged,
        ...(!busy && page && { preserved: page }),
        ...(!busy && review && { recovery: review.ticket.offer }),
      }
    },
  }
}
