import type { FlightPlayer } from '../cloud/player'
import type { Progression, SaveWhen, SlotHeader, SurveySave } from '../core/contracts'
import {
  clearPendingStart,
  leaveSpot,
  readStartCommit,
  rememberStartCommit,
} from '../core/flightStart'
import { BackupPreservationError } from '../game/archiveRecovery'
import { ArchiveConflict } from '../game/archiveStorage'
import { inner, norm } from '../physics/vectors'
import type { FlightSlot, Passage } from './journey'
import { rememberTrip } from './autopilotReload'
import type { trackFlight } from './journeyRecord'
import { practiceWorld } from './practiceWorlds'
import type { Ticks } from './ticks'

// Keep long burns and walks bounded even when the controls never come to rest.
// A continuous coast needs far fewer writes than an active manoeuvre.
const editDelay = 900
const continuousDelay = 4000
const coastInterval = 30000
const recoveryUnavailable = 'Recovery unavailable · check browser storage'
type Capture = ReturnType<ReturnType<typeof trackFlight>['checkpoint']>

// A candidate scene must not own storage until it has actually been adopted.
export function flightProgress(
  player: FlightPlayer,
  t: Ticks,
  { journal }: Progression,
  log: ReturnType<typeof trackFlight>,
  failed: (message: string) => void,
  passage: Pick<Passage, 'voyage' | 'verifyPrevious' | 'shared' | 'preview' | 'recovered' | 'time'>,
  slot: FlightSlot,
  saveOnAdoption: boolean,
) {
  const { authority } = passage.voyage
  const { mode } = authority
  const lifetime = new AbortController()
  const { signal } = lifetime
  let dirty = false
  let generation = 0
  // A verified snapshot can contain the latest reward even if the ship
  // has already spent more fuel. A later collection needs its own write.
  let rewardGeneration = 0
  let active: Promise<void> | undefined
  let writing = -1
  let pendingCommit: string | undefined
  let keptSeparate = !!slot.header && player.keptSeparate(slot.header)
  let again = false
  let urgent = false
  let preserved: { generation: number; revision: number; commitId: string } | undefined
  let confirmed: typeof preserved
  let claimed: { generation: number; commitId: string | undefined } | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let recoveryWarning: ReturnType<typeof setTimeout> | undefined
  let error = ''
  let checkpointFailed = false
  let conflict = false
  let changedPilot = !player.current()
  let checkpoints = 0
  let lastWrite = -Infinity
  /** A burn has fired since the last moment the flight could be saved. */
  let fired = false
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
  let trip = ''
  let ports = t.ports?.log
  let mission = t.missions?.revision
  let sites = t.landing?.field.samples.length
  let distance = t.landing?.field.display?.walker.distance
  let heading = t.landing?.field.display?.walker.heading
  let discoveries = journal.discoveries
  let visits = journal.visited
  let samples = journal.sampled
  let upgrades = journal.upgrades

  // A hover may remain above the contact solver indefinitely. Waiting
  // alone will not create a safe checkpoint for its survey or sample.
  function landingInProgress() {
    if (t.ship.landed) return false
    if (t.landing?.assisted || t.landing?.local) return true
    const flight = t.current()
    return flight.altitude <= (flight.reliefBound ?? 0)
  }

  // Match the writer's refusal first. A broken log or invalid plan can
  // coexist with a perfectly ordinary hover, burn or station approach.
  function saveWhen(reason = log.saveProblem()): SaveWhen {
    if (conflict || changedPilot || error || slot.unreadable || checkpointFailed || t.endCause)
      return ''
    const auto = t.autopilot
    switch (reason) {
      case 'Close station controls or dock to resume autosaving':
        // True on the way out too, when the pilot has no reason to dock.
        return t.ports?.display.port ? 'Dock or close to save' : ''
      case 'Finish or abort the burn first':
        // An unexplained pilot hold isn't proof of a burn. Manual
        // alignment and countdown already save with ignition disarmed.
        if (t.ship.hold === 'pilot' || t.planning.display.guidance?.phase !== 'burning') return ''
        break
      case 'Disengage the autopilot first':
      case 'Autopilot is flying · Wait for the hover':
      case 'Autopilot is hovering · Land or climb to orbit first':
      case 'Autopilot is climbing · Wait for orbit':
        if (!auto?.busy) return ''
        if (auto.display.phase === 'steering') {
          if (reason === 'Autopilot is climbing · Wait for orbit') return 'Saves in open space'
          return auto.display.request?.program === 'descend' ? 'Saves after landing' : ''
        }
        if (auto.display.phase !== 'burning') return ''
        break
      case 'Wait for touchdown or reach open space':
      case 'Wait for touchdown or climb above high terrain':
      case 'Autosave resumes after landing or leaving the atmosphere': {
        const { landing, ship } = t
        const { orbit, primary } = t.current()
        // A low pass or a graze of the air comes out again without a landing.
        const passing =
          !landing?.assisted && !landing?.local && orbit.periapsis > primary.body.radius
        if (
          passing ||
          (reason === 'Autosave resumes after landing or leaving the atmosphere' &&
            !practiceWorld(primary.body))
        )
          return 'Saves in open space'
        // Launch starts in Rate, before the pilot chooses Climb to orbit.
        // Ignore small upward motion as the gear settles.
        const rising = inner(ship.position, ship.velocity) > 0.5 * norm(ship.position)
        return landing?.ascending || (rising && !landing?.hovering && !landing?.approaching)
          ? 'Saves in open space'
          : 'Saves after landing'
      }
      default:
        // Even "Wait for stable ground support" can mean a stranded plan
        // on a landed ship. There is no known next checkpoint.
        return ''
    }
    const flight = t.current()
    return t.inGas() || t.landing?.local || flight.altitude <= (flight.reliefBound ?? 0)
      ? ''
      : 'Saves after this burn'
  }

  // The checkpoint refusal describes what blocked the writer. It is not
  // necessarily a safe instruction for the pilot. Taking over from a
  // powered descent cuts thrust, and a held hover never touches down.
  function saveAdvice(reason: string) {
    const auto = t.autopilot
    if (auto?.engaged) {
      const { request, label } = auto.display
      if (request?.program === 'descend' && (label === 'Descent' || label === 'Coast to braking')) {
        if (t.landing?.assisted)
          return 'Let Approach reach a low hover. Over clear ground, choose Landing controls → Rate → Settle −0.5'
        return 'Keep Autopilot on. At hover, choose Autopilot → Climb to orbit → Engage instead'
      }
      if (auto.busy) return 'Keep Autopilot on until the manoeuvre finishes'
    }
    if (t.landing?.ascending) return 'Let the climb finish in orbit'
    if (t.landing?.hovering || t.landing?.approaching)
      return 'Land or reach open space. At low hover over clear ground, choose Landing controls → Rate → Settle −0.5'
    if (landingInProgress()) return 'Land under control on clear ground or fly back to open space'
    return reason
  }

  function edited() {
    generation++
    if (dirty) return
    // Some engines finish navigation before a write started by pagehide
    // can land. Queue the checkpoint without cancelling exit.
    window.addEventListener('beforeunload', leaving, { signal })
    dirty = true
    preview = false
    initialHover = false
    if (generation === 1 && !signal.aborted && !conflict && player.current()) leaveSpot()
  }

  function report(message: string) {
    if (signal.aborted || error === message) return
    error = message
    failed(message)
  }

  function stopStaleFlight() {
    conflict = true
    clearTimeout(timer)
    // A marker alone doesn't tell us that an unreadable slot has a
    // usable update. Protect the slot without promising a flight to load.
    report(
      slot.unreadable
        ? 'Autosave unavailable · Check this device’s save in Flights.'
        : 'Another flight changed on this device. This tab cannot save. Load the updated flight via Flights.',
    )
  }

  // A ping is only a hint. Read this pilot's small local revision marker,
  // without acquiring the archive's selection lock or decoding a flight.
  // Legacy slots can have a marker *below* their real revision. Full byte
  // and ownership checks still belong to the archive on every write.
  async function recheck() {
    changedPilot = !player.current()
    if (signal.aborted || conflict || changedPilot) return
    if (active) await active
    if (signal.aborted || conflict) return
    try {
      const { revision } = await player.state(
        mode,
        AbortSignal.any([signal, AbortSignal.timeout(5000)]),
      )
      if (active) await active
      if (!signal.aborted && revision > slot.revision) stopStaleFlight()
    } catch {
      // An unavailable marker cannot establish a conflict. The writer
      // reports storage problems and retries through the normal path.
    }
  }
  let channel: BroadcastChannel | undefined
  try {
    channel = new window.BroadcastChannel('thegreatunknown.flight.' + mode)
    channel.onmessage = recheck
  } catch {
    // Storage-restricted contexts can still check on focus and on write.
  }
  window.addEventListener('focus', recheck, { signal })
  window.addEventListener(
    'storage',
    () => {
      changedPilot = !player.current()
    },
    { signal },
  )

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
    clearTimeout(recoveryWarning)
    // An older scene can finish committing after the pilot has switched
    // flights. Only the active scene owns the current history entry.
    if (!signal.aborted) clearPendingStart()
    slot.header = header
    slot.revision = header.revision
    slot.replacing = false
    delete slot.retry
    delete slot.launch
    delete slot.unreadable
    preview = false
    savedTime = header.time!
    lastWrite = performance.now()
    checkpoints++
    checkpointFailed = false
    error = ''
    conflict = false
    if (!signal.aborted) {
      const current = version === generation
      if (current) {
        dirty = false
        if (t.nav.warp <= 1) window.removeEventListener('beforeunload', leaving)
      }
      // A warp edit can leave the flight dirty after this write. The
      // snapshot still covers a copy we resumed or failed to refresh.
      // Leave a newer interruption in place for its own verified save.
      const copy = preserved ?? claimed
      if (current || (copy && copy.generation <= version)) await retireCopy()
    }
    // Until the old recovery copy retires, Collect needs a guarded
    // read before it can write. Reloading on the receipt can discard
    // that read. Keep the pilot's warning and the notification in sync.
    if (version >= rewardGeneration) rewardGeneration = 0
    try {
      channel?.postMessage(null)
    } catch {
      // Optional cross-tab notification must not fail a completed save.
    }
  }

  async function retireCopy() {
    // A collection during retirement must still compare against our copy.
    // A failed delete leaves that same ownership check for the next edit.
    const retiring = preserved
    try {
      if (!player.autosave.reserved) await player.autosave.clear(mode)
    } catch {
      return
    }
    if (preserved === retiring) preserved = undefined
    if (confirmed === retiring) confirmed = undefined
    claimed = undefined
  }

  async function commit() {
    if (signal.aborted || conflict || !dirty || !player.current()) return
    writing = generation
    let state: Capture
    try {
      // The last good orbit, berth or supported landing remains available
      // throughout unsafe flight and after a loss.
      state = log.checkpoint()
    } catch {
      // Even after the ordinary gates pass, the snapshot itself can fail
      // validation. Don't predict another save until a retry succeeds.
      if (!log.saveProblem()) checkpointFailed = true
      if (!t.endCause && !t.nav.paused) schedule(2000)
      return
    }
    const version = generation
    const write = AbortSignal.any([signal, AbortSignal.timeout(60000)])
    try {
      // Visibility loss can queue the interruption copy before flush starts.
      // Reuse its reservation only for the same edit and observed parent.
      pendingCommit =
        preserved?.generation === version && preserved.revision === slot.revision
          ? preserved.commitId
          : crypto.randomUUID()
      // WebKit can discard an exit transaction queued behind even the
      // archive's first read. Protect earned rewards and paid arrivals
      // before verification, using the same safe snapshot and write ID.
      const firstSave = saveOnAdoption && checkpoints === 0
      if (preserved ? preserved.commitId !== pendingCommit : firstSave || rewardGeneration > 0)
        capture(state, pendingCommit)
      const expected = slot.header ?? (await player.archive.inspect(mode, write))
      // A blocked launch starts with revision zero and can acquire
      // only an empty slot without selecting a flight again.
      if (expected.revision !== slot.revision) throw new ArchiveConflict()
      const checkBackup = slot.replacing && (await player.hasBackup(mode, write))
      const previous =
        expected.seed !== null && (expected.seed !== authority.seed || checkBackup)
          ? await passage.verifyPrevious(expected, write, checkBackup)
          : undefined
      if (!player.current()) {
        pendingCommit = undefined
        return
      }
      const written = await player.archive.write(expected, state.record, authority, write, {
        preservePrevious: previous ?? slot.replacing,
        ...context(state),
        deferSync: !urgent,
        commitId: pendingCommit,
      })
      pendingCommit = undefined
      if (previous === 'separate' || player.keptSeparate(written)) keptSeparate = true
      await saved(written, version)
    } catch (reason) {
      pendingCommit = undefined
      if (signal.aborted) return
      if (reason instanceof ArchiveConflict) {
        stopStaleFlight()
      } else {
        report(
          reason instanceof BackupPreservationError
            ? 'Autosave paused · cannot preserve the previous local save. Export in Saved flights copies only the last saved flight. New progress is unsaved.'
            : reason instanceof DOMException && reason.name === 'QuotaExceededError'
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

  function context({ approach }: Capture) {
    return {
      ...(slot.retry && { retry: slot.retry }),
      ...(approach && { approach, ...(slot.launch && { launch: slot.launch }) }),
    }
  }

  function capture(state: Capture, commitId: string) {
    if (player.autosave.reserved) return
    // Reserve the ID immediately for exit. If several refreshes fail in
    // succession, only the last confirmed copy is a valid retry target.
    const refreshOf = preserved?.commitId ?? claimed?.commitId
    const copy = { generation, revision: slot.revision, commitId }
    preserved = copy
    void player.autosave
      .write(state.record, slot.revision, slot.replacing, commitId, refreshOf, context(state))
      .then(
        (written) => {
          if (written) confirmed = copy
        },
        () => {
          if (preserved !== copy) return
          preserved = confirmed
          if (dirty) report(recoveryUnavailable)
        },
      )
    return commitId
  }

  // Decoding, validation and hashing may outlive the closing page. Queue
  // a structured clone synchronously on the warmed connection, then let a
  // surviving tab finish the ordinary verified write whenever possible.
  function preserve() {
    if (signal.aborted || conflict || !player.current()) return
    observe()
    coastProgress()
    return preserveEdit()
  }

  function preserveEdit() {
    if (!dirty) return
    // Two tabs can recover the same copy. Hiding an untouched recovery
    // must not displace a newer edit in the other tab.
    if (claimed?.generation === generation) return
    // Losing the recovery insert does not cancel the same edit's archive
    // write. Keep its ID for reload without touching the other tab's copy.
    if (preserved?.generation === generation && preserved.revision === slot.revision)
      return preserved.commitId
    if (player.autosave.reserved) {
      // With recovery occupied at launch, the archive can still finish
      // this exact edit. Do not displace a previously verified Continue
      // choice with an unconfirmed jump or service write.
      if (writing === generation && !readStartCommit()?.continued) return pendingCommit
      return
    }
    try {
      return capture(log.checkpoint(), pendingCommit ?? crypto.randomUUID())
    } catch {
      // No restorable state right now. Leave the last good copy intact.
    }
  }

  function leaving() {
    const commitId = preserve()
    // The callback can arrive after navigation, even when another tab
    // already owns the recovery key. A queued write is not a receipt.
    if (commitId) rememberStartCommit(commitId)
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
    // Record engagement changes while the entry is still writable. Some
    // browsers snapshot history before dispatching pagehide on reload.
    const program = t.autopilot?.engaged ? t.autopilot.display.title : ''
    if (program !== trip) {
      trip = program
      rememberTrip(player, authority, trip)
    }
    const field = t.landing?.field
    const walker = field?.display?.walker
    const stopping = !paused && t.nav.paused
    if (paused && !t.nav.paused && dirty && !active) schedule(editDelay)
    if (stopping) coastProgress()
    paused = t.nav.paused
    const rewarded =
      discoveries.length < journal.discoveries.length || samples.length < journal.sampled.length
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
      if (rewarded) {
        rewardGeneration = generation
        // A slow earlier save delays the next commit. Capture this reward
        // now against that write, then rebase only after it succeeds.
        if (active && !signal.aborted && !conflict && player.current()) preserveEdit()
      }
      if (!milestone && !stopping && timer === undefined)
        schedule(Math.max(editDelay, lastWrite + continuousDelay - performance.now()))
    }
    // A newly chosen, as yet empty orbit is useful even before the first
    // burn. Opening a shared link or an existing slot is only a preview.
    if (stopping && !slot.header && !preview && !initialHover && !t.endCause) edited()
    // The save line promises this. A quick Autopilot coast can reach the
    // next manoeuvre before the usual retry comes round.
    if (t.planning.display.guidance?.phase === 'burning') fired = true
    const burned = fired && !log.saveProblem()
    if (burned) fired = false
    if (stopping || milestone || burned) void flush()
  }

  // Fly from Earth appears at touchdown, a moment before the landing is
  // stored. A stalled save falls back to the usual warning and copy.
  function flyFromEarth(event: MouseEvent) {
    const link = event.target instanceof Element && event.target.closest('a.ldEarth')
    if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return
    observe()
    if (!dirty) return
    event.preventDefault()
    const go = () => location.assign((link as HTMLAnchorElement).href)
    void wait(AbortSignal.any([signal, AbortSignal.timeout(5000)])).then(go, () => {
      if (!signal.aborted) go()
    })
  }

  document.addEventListener('visibilitychange', visibility, { signal })
  document.addEventListener('click', flyFromEarth, { signal })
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
  if (passage.recovered) player.autosave.claim(passage.recovered.id, mode)
  // Warm before input is enabled. A first edit and a reload can happen
  // in the same task, leaving no time to open IndexedDB in pagehide.
  if (!player.autosave.reserved) void player.autosave.prepare()
  if (passage.recovered || saveOnAdoption) {
    edited()
    if (passage.recovered) claimed = { generation, commitId: passage.recovered.pendingCommit }
    void flush()
    // An unavailable check skips capture entirely. Give a quick verified
    // save time to finish before warning about the missing interruption copy.
    if (saveOnAdoption && player.autosave.reserved === 'unavailable')
      recoveryWarning = setTimeout(() => {
        if (active && !error && player.current()) report(recoveryUnavailable)
      }, editDelay)
  }

  return {
    observe,
    // pagehide can be the only exit event before the scene is disposed.
    // Hand off the same write ID as beforeunload, even after a hidden flush.
    preserve: leaving,
    flush,
    wait,
    saved,
    saveWhen,
    surveySave(): SurveySave {
      if (conflict) return slot.unreadable ? 'storage' : 'stale'
      if (changedPilot) return 'pilot'
      if (error || slot.unreadable) return 'storage'
      if (t.endCause) return 'ready'
      if (checkpointFailed) return rewardGeneration ? 'blockedWithRewards' : 'blocked'
      const reason = log.saveProblem()
      if (reason) {
        if (rewardGeneration)
          return landingInProgress() && saveWhen(reason)
            ? 'landingWithRewards'
            : 'blockedWithRewards'
        return initialHover && t.landing?.hovering && saveWhen(reason) === 'Saves after landing'
          ? 'approach'
          : 'blocked'
      }
      return rewardGeneration ? 'pending' : 'ready'
    },
    inspected(header: SlotHeader) {
      if (header.revision !== slot.revision) stopStaleFlight()
    },
    leaveWarning(stalled = false) {
      if (!dirty || t.endCause) return ''
      const loss = rewardGeneration
        ? 'You’ll lose any unsaved survey data and samples.'
        : 'You’ll lose flight progress since the last autosave.'
      if (stalled && active)
        return (
          'Autosave has not finished. ' +
          loss +
          ' Cancel to keep waiting or confirm again to leave.'
        )
      if (!player.current())
        return loss + ' Cancel and switch back to this pilot to resume autosaving.'
      if (conflict) return loss + ' This tab can no longer save. Cancel to stay here.'
      if (error) return loss + ' Cancel and check browser storage before leaving.'
      const reason = log.saveProblem()
      if (!reason) return ''
      return (
        loss +
        ' Cancel and return to flight. ' +
        saveAdvice(reason) +
        '. Wait for autosave before leaving.'
      )
    },
    saveNotice() {
      if (checkpointFailed) return ''
      const reason = log.saveProblem()
      if (!reason) return log.saveNotice()
      const when = saveWhen(reason)
      // The status line already says both of these in full.
      if (when === 'Dock or close to save') return ''
      if (when === 'Saves after this burn' && t.autopilot?.busy) return ''
      // The status line already carries the advice for earned rewards.
      return rewardGeneration || initialHover ? '' : saveAdvice(reason)
    },
    status() {
      if (!player.current()) return 'Pilot changed · reopen the game to continue'
      if (error) return error
      if (slot.unreadable) return 'Autosave unavailable · check browser storage'
      if (checkpointFailed)
        return rewardGeneration ? 'Rewards unsaved · Autosave paused' : 'Autosave paused'
      if (active) return 'Autosaving…'
      if (t.endCause) return 'Flight ended · Autosave stopped'
      if (rewardGeneration) {
        const reason = log.saveProblem()
        return (
          'Rewards unsaved · ' +
          (reason ? saveAdvice(reason) : 'Wait for autosave before reloading')
        )
      }
      const reason = log.saveProblem()
      if (reason) {
        const when = saveWhen(reason)
        if (when === 'Dock or close to save') return 'Dock or close station controls to save'
        if (when === 'Saves after this burn' && t.autopilot?.busy)
          return 'Saves after this burn. Let Autopilot finish. Reloading now can lose progress since your last save.'
        return when || 'Autosave waiting for safe flight'
      }
      if (dirty) return 'Autosave pending'
      if (preview) return 'Autosave starts when you fly'
      if (!slot.header) return 'Autosave on'
      let status = 'Autosaved on this device'
      if (t.autopilot?.engaged && !t.autopilot.busy) status += ' · Autopilot off on load'
      if (keptSeparate) status += ' · Previous flight in Preserved copies'
      return status
    },
    stats: () => ({ unsaved: dirty, checkpoints }),
    dispose() {
      lifetime.abort()
      channel?.close()
      channel = undefined
      clearTimeout(timer)
      clearTimeout(recoveryWarning)
      clearInterval(coast)
    },
  }
}
