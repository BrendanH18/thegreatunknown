import type { FlightPlayer } from '../cloud/player'
import type { FlightRecord, Progression, SlotHeader } from '../core/contracts'
import { ArchiveConflict } from '../game/archiveStorage'
import type { FlightSlot, Passage } from './journey'
import type { trackFlight } from './journeyRecord'
import type { Ticks } from './ticks'

// Keep long burns and walks bounded even when the controls never come to rest.
// A continuous coast needs far fewer writes than an active manoeuvre.
const editDelay = 900
const continuousDelay = 4000
const coastInterval = 30000

// A candidate scene must not own storage until it has actually been adopted.
export function flightProgress(
  player: FlightPlayer,
  t: Ticks,
  { journal }: Progression,
  log: ReturnType<typeof trackFlight>,
  failed: (message: string) => void,
  passage: Pick<Passage, 'voyage' | 'verifyPrevious' | 'shared' | 'preview' | 'recovered' | 'time'>,
  slot: FlightSlot,
  checkpoint: boolean,
) {
  const { authority } = passage.voyage
  const { mode } = authority
  const lifetime = new AbortController()
  const { signal } = lifetime
  let dirty = false
  let generation = 0
  let active: Promise<void> | undefined
  let writing = -1
  let again = false
  let urgent = false
  let preserved = -1
  let timer: ReturnType<typeof setTimeout> | undefined
  let error = ''
  let conflict = false
  let checkpoints = 0
  let lastWrite = -Infinity
  let savedTime = passage.time
  let preview = !!passage.preview || !!passage.shared
  let paused = t.nav.paused
  let fuel = t.ship.fuel
  // A landing approach aims the ship and spends fuel to hover before
  // the pilot has touched a control. Keep that preview clean.
  let initialHover = t.landing?.hovering
  let hold = t.ship.hold
  let landed = t.ship.landed
  let primary = t.ship.frameId
  let integrity = t.ship.integrity
  let target = t.nav.target
  let nodes = t.nav.nodes
  let warp = t.nav.warp
  let ports = t.ports?.log
  let mission = t.missions?.revision
  let sites = t.landing?.field.samples.length
  let distance = t.landing?.field.display?.walker.distance
  let heading = t.landing?.field.display?.walker.heading
  let discoveries = journal.discoveries
  let visits = journal.visited
  let samples = journal.sampled
  let upgrades = journal.upgrades

  function edited() {
    generation++
    if (dirty) return
    // Some engines finish navigation before a write started by pagehide
    // can land. This listener only queues IDB work and never cancels exit.
    window.addEventListener('beforeunload', preserve, { signal })
    dirty = true
    preview = false
    initialHover = false
    if (passage.shared && location.search)
      history.replaceState(history.state, '', '/play' + location.hash)
  }

  function report(message: string) {
    if (signal.aborted || error === message) return
    error = message
    failed(message)
  }

  function stopStaleFlight() {
    conflict = true
    clearTimeout(timer)
    report('Another flight changed on this device. Reopen it from Saved flights to continue.')
  }

  function schedule(delay: number) {
    if (timer !== undefined || signal.aborted || conflict) return
    timer = setTimeout(() => {
      timer = undefined
      void flush(false)
    }, delay)
  }

  // Advance the cursor only after the row, stamp and (for a pilot) pending
  // cloud request have all committed. Never adopt an intervening writer.
  async function saved(header: SlotHeader, version = generation) {
    slot.header = header
    slot.revision = header.revision
    slot.replacing = false
    delete slot.unreadable
    preview = false
    savedTime = header.time!
    lastWrite = performance.now()
    checkpoints++
    error = ''
    conflict = false
    if (version !== generation || signal.aborted) return
    dirty = false
    if (t.nav.warp <= 1) window.removeEventListener('beforeunload', preserve)
    if (!player.autosave.reserved) await player.autosave.clear(mode).catch(() => {})
  }

  async function commit() {
    if (signal.aborted || conflict || !dirty || !player.current()) return
    writing = generation
    let record: FlightRecord
    try {
      // The last good orbit, berth or supported landing remains available
      // throughout unsafe flight and after a loss.
      record = log.snapshot()
    } catch {
      if (!t.endCause && !t.nav.paused) schedule(2000)
      return
    }
    const version = generation
    const write = AbortSignal.any([signal, AbortSignal.timeout(60000)])
    try {
      const expected = slot.header ?? (await player.archive.inspect(mode, write))
      // A blocked launch starts with revision zero and can acquire
      // only an empty slot without selecting a flight again.
      if (expected.revision !== slot.revision) throw new ArchiveConflict()
      delete slot.unreadable
      if (expected.seed !== null && expected.seed !== authority.seed)
        await passage.verifyPrevious(expected, write)
      if (!player.current()) return
      const written = await player.archive.write(expected, record, authority, write, {
        preservePrevious: slot.replacing,
        deferSync: !urgent,
      })
      await saved(written, version)
    } catch (reason) {
      if (signal.aborted) return
      if (reason instanceof ArchiveConflict) {
        stopStaleFlight()
      } else {
        report(
          reason instanceof DOMException && reason.name === 'QuotaExceededError'
            ? 'Autosave paused · free up space on this device'
            : 'Autosave unavailable · check browser storage and your saved flights',
        )
        if (!t.nav.paused) schedule(10000)
      }
    }
  }

  function flush(immediate = true) {
    clearTimeout(timer)
    timer = undefined
    if (immediate) {
      urgent = true
      if (!dirty) player.flushSync()
    }
    if (active) {
      if (generation !== writing) again = true
      return active
    }
    if (!dirty || signal.aborted || conflict) {
      urgent = false
      return
    }
    active = (async () => {
      do {
        again = false
        await commit()
      } while (again && dirty && !signal.aborted && !conflict)
    })().finally(() => {
      active = undefined
      if (urgent && !signal.aborted) player.flushSync()
      urgent = false
    })
    return active
  }

  // Cancelling a menu must not cancel the durable write or hold up the
  // next dialog until the archive's much longer timeout.
  async function wait(until: AbortSignal) {
    until.throwIfAborted()
    const current = flush()
    if (!current) return
    await new Promise<void>((resolve, reject) => {
      const stop = () => reject(until.reason)
      until.addEventListener('abort', stop, { once: true })
      void current.then(resolve, reject).finally(() => until.removeEventListener('abort', stop))
    })
  }

  // Decoding, validation and hashing may outlive the closing page. Queue
  // a structured clone synchronously on the warmed connection, then let a
  // surviving tab finish the ordinary verified write whenever possible.
  function preserve() {
    if (signal.aborted || conflict || !player.current()) return
    observe()
    coastProgress()
    if (!dirty || player.autosave.reserved || preserved === generation) return
    try {
      const record = log.snapshot()
      preserved = generation
      void player.autosave.write(record, slot.revision, slot.replacing).catch(() => {
        preserved = -1
        if (dirty) report('Recovery unavailable · check browser storage')
      })
    } catch {
      // No restorable state right now. Leave the last good copy intact.
    }
  }

  function visibility() {
    if (document.hidden) {
      preserve()
      void flush()
    }
  }

  function coastProgress() {
    if (dirty || preview || initialHover || t.endCause || t.ship.landed || t.ports?.attached) return
    const elapsed = t.current().time - savedTime
    // Just viewing a resumed flight at 1× should not churn its history.
    // At warp the next second of wall time can advance several days.
    if (elapsed > 0 && (t.nav.warp > 1 || warp > 1 || elapsed >= coastInterval / 1000)) edited()
  }

  function observe() {
    const field = t.landing?.field
    const walker = field?.display?.walker
    const stopping = !paused && t.nav.paused
    if (paused && !t.nav.paused && dirty && !active) schedule(editDelay)
    if (stopping) coastProgress()
    paused = t.nav.paused
    const milestone =
      landed !== t.ship.landed ||
      primary !== t.ship.frameId ||
      ports !== t.ports?.log ||
      mission !== t.missions?.revision ||
      sites !== field?.samples.length ||
      (distance !== undefined) !== !!walker ||
      discoveries !== journal.discoveries ||
      upgrades !== journal.upgrades ||
      samples !== journal.sampled ||
      visits !== journal.visited
    if (
      milestone ||
      !!(t.nav.controls?.pitch || t.nav.controls?.yaw || t.nav.controls?.roll) ||
      distance !== walker?.distance ||
      heading !== walker?.heading ||
      (!(initialHover && t.landing?.hovering) && (fuel !== t.ship.fuel || hold !== t.ship.hold)) ||
      integrity !== t.ship.integrity ||
      target !== t.nav.target ||
      nodes !== t.nav.nodes ||
      warp !== t.nav.warp
    ) {
      landed = t.ship.landed
      primary = t.ship.frameId
      ports = t.ports?.log
      mission = t.missions?.revision
      sites = field?.samples.length
      distance = walker?.distance
      heading = walker?.heading
      fuel = t.ship.fuel
      hold = t.ship.hold
      integrity = t.ship.integrity
      target = t.nav.target
      nodes = t.nav.nodes
      warp = t.nav.warp
      discoveries = journal.discoveries
      visits = journal.visited
      samples = journal.sampled
      upgrades = journal.upgrades
      edited()
      if (!milestone && !stopping && timer === undefined)
        schedule(Math.max(editDelay, lastWrite + continuousDelay - performance.now()))
    }
    // A newly chosen, as yet empty orbit is useful even before the first
    // burn. Opening a shared link or an existing slot is only a preview.
    if (stopping && !slot.header && !preview && !initialHover && !t.endCause) edited()
    if (stopping || milestone) void flush()
  }

  document.addEventListener('visibilitychange', visibility, { signal })
  const coast = setInterval(() => {
    if (
      preview ||
      initialHover ||
      t.nav.paused ||
      document.hidden ||
      t.ship.landed ||
      t.ports?.attached
    )
      return
    if (t.current().time !== savedTime) {
      edited()
      void flush(false)
    }
  }, coastInterval)
  if (passage.recovered) player.autosave.claim(passage.recovered, mode)
  // Warm before input is enabled. A first edit and a reload can happen
  // in the same task, leaving no time to open IndexedDB in pagehide.
  if (!player.autosave.reserved) void player.autosave.prepare()
  if (passage.recovered || checkpoint) {
    edited()
    void flush()
  }

  return {
    observe,
    preserve,
    flush,
    wait,
    saved,
    inspected(header: SlotHeader) {
      if (header.revision !== slot.revision) stopStaleFlight()
    },
    status() {
      if (!player.current()) return 'Pilot changed · reopen the game to continue'
      if (error) return error
      if (active) return 'Autosaving…'
      if (dirty) return log.problem() ? 'Autosave waiting for safe flight' : 'Autosave pending'
      if (slot.unreadable) return 'Autosave unavailable · check browser storage'
      if (preview) return 'Autosave starts when you fly'
      return slot.header ? 'Autosaved on this device' : 'Autosave on'
    },
    stats: () => ({ unsaved: dirty, checkpoints }),
    dispose() {
      lifetime.abort()
      clearTimeout(timer)
      clearInterval(coast)
    },
  }
}
