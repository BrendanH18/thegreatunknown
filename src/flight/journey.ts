import {
  clearPendingStart,
  rememberContinuedStart,
  type EntryIntent,
  type FlightStart,
} from '../core/flightStart'
import { retired as finishJourney, refuseTransfer } from '../../tools/flight/orbit-transfer/index'
import { mountFlightSound, type FlightSoundTicket } from '../audio/flightSound'
import { createJobs, createRandom } from '../core'
import { untilAborted } from '../core/untilAborted'
import { starterLayout, type OpeningSpot, type FlightSpot } from '../core/spot'
import type { Key } from '../observatory/contracts'
import { currentRecord, verifyFlight } from '../game/flightRecord'
import { ArchiveConflict } from '../game/archiveStorage'
import { canBackUp } from '../game/archiveVerified'
import { followsCommit } from '../game/autosave'
import { verifyBerth } from '../physics/ports'
import type {
  Flight,
  VerifiedArchive,
  OpenStoredWorld,
  PracticeApproach,
  FlightRecord,
  JobPool,
  MapDecoder,
  Mode,
  Random,
  SandboxOrbit,
  Ship,
  SlotHeader,
  StarSystem,
  Voyage,
} from '../core/contracts'
import { quoteJump } from '../game'
import { createPlayer, type FlightPlayer } from '../cloud/player'
import { createVoyage } from '../universe'
import { earthDecoder } from './earthStream'
import { arrivalTime } from './arrival'
import type { nearSurfaceStart } from './landingStart'
import {
  canShareOrbit,
  frameSandboxOrbit,
  insertion,
  restoredShip,
  sandboxStart,
  spotOrbit,
} from './journeyOrbit'
import { verifiedService, type ServiceTransfer } from './journeyService'
import { createSceneBudget, retired, type SceneLease } from './sceneBudget'
import { flightDisplay, openView, taskWorker } from './view'
import { continueFlight, RecoveryChanged, type SavedFlight } from './continueFlight'
import { transferWorlds } from './transferWorld'

class SpotUnavailable extends Error {}

interface Selection {
  voyage: Voyage
  random: Random
  /** A jump or refit continues the same flight and its compare-and-swap history. */
  progress?: FlightSlot
  /** Launch choices only. Keep them through jumps and refits, never in a save. */
  retry?: Extract<Transfer, { kind: 'new' }>
}

export interface FlightSlot {
  revision: number
  /** A blocked read must not grant permission to replace an existing flight. */
  unreadable?: boolean
  header?: SlotHeader
  /** Keep one backup when the first real change takes over another flight. */
  replacing: boolean
  /** A crash retry must never rotate the original backup on a later attempt. */
  retry?: true
  /** Starting pose of a new flight until its first successful save. */
  launch?: FlightRecord
}

type Transfer =
  | ServiceTransfer
  | {
      kind: 'new'
      mode: Mode
      seed: number
      spot?: FlightSpot
      orbit?: SandboxOrbit
      approach?: PracticeApproach
      /** Null means inspection failed. Do not adopt a later occupant. */
      previous?: SlotHeader | null
      retry?: boolean
    }
  | SavedFlight
  | { kind: 'jump'; id: string; record: FlightRecord; departure: () => Flight }

export interface Departure {
  flight: () => Flight
  fuel: number
  time: number
}

export interface Passage extends Selection {
  readonly initial: boolean
  readonly recovered?: { id: string; pendingCommit: string | undefined }
  readonly resumed?: boolean
  readonly rewound?: boolean
  readonly shared?: boolean
  readonly rejectedLocation?: Mode
  readonly preview?: boolean
  readonly generation: number
  readonly framePrimary?: boolean
  readonly observatory?: Key
  sound?: Pick<FlightSoundTicket, 'audio' | 'controls'>
  system: StarSystem
  ship: Ship
  time: number
  record?: FlightRecord
  landing?: Awaited<ReturnType<typeof nearSurfaceStart>>
  serviceNotice?: string
  departure?: Departure
  /** Installed by the flight controls, called once after a successful reveal. */
  startAutosave?: () => void
  archive: VerifiedArchive
  player?: FlightPlayer
  openStored: OpenStoredWorld
  decoder?: MapDecoder
  jobs: JobPool
  exchange(next: Transfer, signal: AbortSignal): Promise<void>
  verifyPrevious(
    header: SlotHeader,
    signal: AbortSignal,
    checkStart: boolean,
  ): Promise<'separate' | undefined>
}

function graphicsWait(signal: AbortSignal) {
  // Startup can outlast verification on a busy graphics device. Retrying
  // uses the same entry and checks the saves again before adopting a view.
  const status = document.querySelector<HTMLElement>('#status')!
  const retry = document.querySelector<HTMLButtonElement>('#retry-loading')!
  const message = status.textContent
  const waiting = 'Flight graphics are taking longer than usual. You can wait or retry.'
  const timer = setTimeout(() => {
    if (signal.aborted) return
    status.textContent = waiting
    retry.hidden = false
  }, 4000)
  return () => {
    clearTimeout(timer)
    retry.hidden = true
    if (status.textContent === waiting) status.textContent = message
  }
}

// One lifetime for a seed and its worker-backed catalogue. New modes and
// restores use distinct authorities. System changes retain the same one.
export async function openGame(
  signal: AbortSignal,
  fail: (reason: unknown) => void,
  opening: FlightStart = { mode: 'sol', seed: 1 },
  spot?: OpeningSpot,
  intent: EntryIntent = 'confirmed',
) {
  // The initial canvas has never drawn. A failed first load must leave
  // only the recovery screen. Later transfers keep a real flight visible.
  document.querySelector<HTMLCanvasElement>('#space')!.style.visibility = 'hidden'
  const jobs = createJobs(taskWorker)
  // Journey replacements share the decoder and one graphics budget.
  // Calibration opens a view directly, outside this lifetime.
  const budget = createSceneBudget()
  const decoder = earthDecoder()
  // The explicit choice belongs to the journey, including ?sound=choice.
  // Every passage gets a ticket so ordinary flight input cannot unlock audio.
  const sound = mountFlightSound(document.querySelector<HTMLElement>('#hud')!, createRandom(1))
  let current: Selection | undefined
  let view: Awaited<ReturnType<typeof openView>> | undefined
  let serial = 0
  let disposed = false
  function dispose() {
    if (disposed) return
    disposed = true
    serial++
    try {
      sound.dispose()
    } catch (error) {
      refuseTransfer(error)
    }
    view?.dispose()
    current?.voyage.dispose()
    player.dispose()
    decoder.dispose()
    jobs.dispose()
    signal.removeEventListener('abort', dispose)
    finishJourney(signal)
  }

  async function select(mode: Mode, seed: number, caller: AbortSignal, starter = false) {
    const random = createRandom(seed)
    const voyage = await createVoyage(mode, seed, random, jobs, caller, starter)
    return { random, voyage }
  }

  // A passage lives as long as its active view. Keep stored-world reads
  // out of exchange's scope, which includes the retired caller's signal.
  const openStored = transferWorlds(jobs)
  const player = createPlayer(openStored)
  const archive = player.archive

  async function verifyPrevious(header: SlotHeader, caller: AbortSignal, checkStart: boolean) {
    if (header.seed === null) return
    let previous = await openStored(header.mode, header.seed, caller)
    try {
      const record = await archive.read(header, previous.authority, caller)
      if (!record) throw new ArchiveConflict()
      if (!checkStart) return
      if (starterLayout(record.voyage.snapshot.journal)) {
        const assisted = await openStored(header.mode, header.seed, caller, true)
        previous.dispose()
        previous = assisted
      }
      if (!(await canBackUp(previous, record, caller))) return 'separate' as const
    } finally {
      previous.dispose()
    }
  }

  // A view keeps this callback until disposal. Give it its own scope:
  // sharing the relay's scope retains the source panel's aborted signal
  // and, through its exception stack, every previous flight.
  function watchLoss() {
    let owner: typeof view
    let lost = false
    return {
      report(reason: unknown) {
        if (owner && owner === view) fail(reason)
        else lost = true
      },
      ready(candidate: NonNullable<typeof view>) {
        owner = candidate
        return !lost && candidate.ready()
      },
    }
  }

  async function exchange(next: Transfer, caller: AbortSignal) {
    const id = ++serial
    caller.throwIfAborted()
    const previous = view
    const origin = current
    const restoring = next.kind === 'load' || next.kind === 'recover'
    const fresh = restoring || next.kind === 'new'
    const lifetime = new AbortController()
    const relay = () => lifetime.abort(caller.reason)
    const conceal = () => {
      if (document.hidden) lifetime.abort(new DOMException('Hidden flight', 'AbortError'))
    }
    if (previous) document.addEventListener('visibilitychange', conceal)
    caller.addEventListener('abort', relay, { once: true })
    const pending = AbortSignal.any([signal, lifetime.signal])
    let opened: Selection | undefined
    let candidate: typeof view
    let lease: SceneLease | undefined
    let audioTicket: FlightSoundTicket | undefined
    const location = next.kind === 'new' ? next.spot : undefined
    let landing: Passage['landing']
    try {
      if (next.kind === 'new')
        opened = await select(next.mode, next.seed, pending, location?.body.includes('/start/'))
      else if (next.kind === 'load' && next.header.seed !== null)
        opened = await select(next.header.mode, next.header.seed, pending)
      else if (next.kind === 'recover') {
        const { mode, seed } = next.autosave.record.voyage.snapshot.journal
        opened = await select(mode, seed, pending)
      } else if (!fresh) opened = origin
      if (!opened) throw new Error('Missing destination')
      let record: FlightRecord | undefined
      if (restoring) {
        const saved =
          next.kind === 'load'
            ? await archive.read(next.header, opened.voyage.authority, pending, next.checkpoint)
            : await verifyFlight(next.autosave.record, opened.voyage.authority, pending)
        if (!saved) throw new Error('Save unavailable')
        record = currentRecord(saved)
        const journal = record.voyage.snapshot.journal
        if (starterLayout(journal)) {
          opened.voyage.dispose()
          opened = await select(journal.mode, journal.seed, pending, true)
        }
      } else if (next.kind === 'jump') record = next.record
      else if (next.kind === 'service')
        record = await verifiedService(next, opened.voyage, previous?.play.read(), pending)
      const { voyage } = opened
      const identity = location && (await voyage.authority.bodies([location.body], pending))[0]
      if (location && (!identity || (location.site && !identity.landable)))
        throw new RangeError('Unknown shared location')
      const key =
        next.kind === 'jump'
          ? next.id
          : (identity?.systemId ?? record?.voyage.snapshot.system.id ?? voyage.home.id)
      const destination = await voyage.resolve(key, pending)
      if (!destination?.available || destination.star.id !== key)
        throw new Error('Destination unavailable')
      const system = voyage.system(destination.star)
      const approach = location?.site
        ? { bodyId: location.body, site: location.site }
        : next.kind === 'new'
          ? next.approach
          : undefined
      if (
        approach &&
        (next.kind !== 'new' || next.orbit !== undefined || voyage.authority.mode !== 'sandbox')
      )
        throw new RangeError('Only new Sandbox flights can choose an approach')
      if (approach || (restoring && record && record.version !== 3 && record.surface)) {
        const { nearSurfaceStart } = await import('./landingStart')
        landing = await nearSurfaceStart(system, voyage.authority.seed, approach, record, pending)
        pending.throwIfAborted()
      }
      const launch =
        landing ??
        (location
          ? spotOrbit(system, location.body, destination)
          : next.kind === 'new' && next.orbit !== undefined
            ? sandboxStart(system, voyage.authority.mode, next.orbit)
            : undefined)
      const time = record?.voyage.snapshot.time ?? launch?.time ?? arrivalTime
      const ship =
        launch?.ship ??
        (next.kind !== 'jump' && record
          ? restoredShip(system, record)
          : insertion(system, destination, time))
      if (next.kind !== 'jump' && record && 'shipLog' in record && record.shipLog.berth)
        verifyBerth(system, ship, time, record.shipLog)
      if (next.kind === 'new') {
        // A retry must never inherit the original launch's stale slot selection.
        const retry = { ...next }
        delete retry.previous
        opened.retry = retry
      } else if (restoring) {
        // Saves predate launch choices. Recreate the verified Sandbox body
        // (or parked site), never the failed trajectory or its fuel balance.
        const { mode, seed } = voyage.authority
        const surface = record && 'surface' in record && record.surface
        const body = ship.frameId
        const spot =
          mode === 'sandbox' && (surface || canShareOrbit(system, body))
            ? {
                seed,
                body,
                ...(surface && {
                  site: { latitude: surface.latitude, longitude: surface.longitude },
                }),
              }
            : undefined
        opened.retry = { kind: 'new', mode, seed, ...(spot && { spot }) }
      }
      let departure: Departure | undefined
      if (next.kind === 'jump') {
        if ('shipLog' in next.record && next.record.shipLog.berth)
          throw new Error('Depart the station first')
        const from = next.record.voyage.snapshot
        const cost = quoteJump(destination.star, from.journal, next.departure())
        if (cost.blocked) throw new Error(cost.blocked)
        departure = { flight: next.departure, fuel: cost.fuelKg, time }
        ship.fuel = from.ship.fuel - cost.fuelKg
        ship.dryMass = from.ship.dryMass
        ship.integrity = from.ship.integrity
        ship.heat = from.ship.heat
      }
      if (fresh) {
        // Pin the revision before the new scene can start. A later import or
        // another running tab must never become this flight's write target.
        const chosen = next.kind === 'load' ? next.header : next.previous
        // A legacy slot can predate the revision counter. Retain the exact
        // observed header, including the archive's digest and revision proof.
        const header =
          chosen === undefined
            ? await archive
                .inspect(
                  voyage.authority.mode,
                  AbortSignal.any([pending, AbortSignal.timeout(5000)]),
                )
                .catch(() => undefined)
            : (chosen ?? undefined)
        pending.throwIfAborted()
        const revision = header?.revision ?? 0
        opened.progress = {
          revision,
          ...(!header && { unreadable: true }),
          ...(header?.revision && { header }),
          replacing:
            !!revision &&
            (next.kind === 'new' ||
              (next.kind === 'recover' &&
                !followsCommit(next.autosave, header, player.commitId) &&
                (next.autosave.replacing || next.autosave.baseRevision !== revision))),
        }
        if (
          opened.progress.replacing &&
          ((next.kind === 'new' && next.retry) || (next.kind === 'recover' && next.autosave.retry))
        )
          opened.progress.retry = true
        if (
          next.kind === 'recover' &&
          next.autosave.launch &&
          !followsCommit(next.autosave, header, player.commitId)
        )
          opened.progress.launch = next.autosave.launch
      }
      const passage: Passage = {
        ...opened,
        initial: !previous,
        shared: !!location || !!(spot && !previous),
        ...(!previous &&
          spot &&
          !location &&
          !('observatory' in spot) && { rejectedLocation: voyage.authority.mode }),
        preview:
          next.kind === 'new' &&
          !!(
            next.retry ||
            opened.progress?.revision ||
            opened.progress?.unreadable ||
            location ||
            (!previous && spot) ||
            (player.signedIn &&
              (player.status() !== 'synced' || (!previous && intent !== 'resume')))
          ),
        ...(next.kind === 'recover' && {
          recovered: { id: next.autosave.id, pendingCommit: next.autosave.pendingCommit },
        }),
        resumed: !previous && next.kind === 'load',
        rewound: next.kind === 'load' && !!next.checkpoint,
        ...(!previous && spot && 'observatory' in spot && { observatory: spot.observatory }),
        generation: id,
        framePrimary:
          next.kind !== 'jump' &&
          frameSandboxOrbit(system, voyage.authority.mode, ship, !!location),
        system,
        ship,
        time,
        archive,
        player,
        decoder,
        jobs,
        exchange,
        verifyPrevious,
        openStored,
        ...(record && { record }),
        ...(landing && { landing }),
        ...(next.kind === 'service' && { serviceNotice: next.message }),
        ...(departure && { departure }),
      }
      pending.throwIfAborted()
      const loss = watchLoss()
      const display = flightDisplay('game', previous?.play.settings)
      if (previous) conceal()
      pending.throwIfAborted()
      lease = budget.reserve(display)
      audioTicket = sound.prepare()
      passage.sound = audioTicket
      const stopWaiting = previous ? undefined : graphicsWait(pending)
      try {
        candidate = await openView('game', pending, loss.report, passage, display, lease)
      } finally {
        stopWaiting?.()
      }
      // A slow launch check need not disable recovery for the entire flight.
      // Once the device slot is readable, check again before taking over.
      // A recovery below has its own exact ID check and claim.
      pending.throwIfAborted()
      const recheck =
        next.kind !== 'recover' &&
        !opened.progress?.unreadable &&
        player.autosave.reserved === 'unavailable'
      // Warm the jump or refit writer alongside any retry so the two opens
      // share one wait. Only a successful check permits an insert at reveal.
      const warm = !fresh && (recheck || !player.autosave.reserved)
      if (recheck || warm)
        await Promise.all([
          recheck && player.autosave.protectExisting(pending),
          warm && untilAborted(pending, player.autosave.prepare),
        ])
      // Adoption claims this copy. Never claim one that another tab has replaced.
      if (
        next.kind === 'recover' &&
        (await player.autosave.read(AbortSignal.any([pending, AbortSignal.timeout(15000)])))?.id !==
          next.autosave.id
      )
        throw new RecoveryChanged()
      if (previous) conceal()
      pending.throwIfAborted()
      if (id !== serial || disposed || !loss.ready(candidate)) throw new Error('Flight changed')
      if (restoring && !player.current()) throw new Error('Pilot changed')
      // A failed verification or graphics startup must leave recovery available.
      if (next.kind === 'load' && next.archiveInterruption) {
        await next.archiveInterruption(pending)
        pending.throwIfAborted()
        if (id !== serial || disposed || !loss.ready(candidate) || !player.current())
          throw new Error('Flight changed')
      }
      if (next.kind === 'service' || next.kind === 'jump') {
        if (!previous?.ready() || previous !== view || current !== origin)
          throw Error('Flight changed')
      }
      if (next.kind === 'service') {
        if (!record) throw Error('Missing service record')
        next.confirm(candidate.play.read(), system, record)
        if (next.source.view === 'cockpit')
          candidate.play.dispatch({ type: 'view', view: 'cockpit' })
        pending.throwIfAborted()
      }
      // The source UI owns caller. Unsubscribe before committing, since
      // retiring that UI aborts its outstanding operations synchronously.
      caller.removeEventListener('abort', relay)
      document.removeEventListener('visibilitychange', conceal)
      candidate.activate()
      // Only a successful synchronous reveal may transfer the mixer.
      // A rejected ticket remains silent and cannot roll back graphics.
      audioTicket.commit(candidate.canvas)
      current = opened
      view = candidate
      // Activation can reject the canvas exchange. Once it succeeds, queue
      // recovery before a visibility observer or another tab can get ahead.
      passage.startAutosave?.()
      delete passage.startAutosave
      // An interruption has no verified replacement yet. Keep the chosen
      // mode and seed without using the old device write to skip review.
      const recoveryChoice = next.kind === 'recover' && (!!previous || intent === 'requested')
      const rewind = next.kind === 'load' && next.checkpoint
      const menuChoice =
        previous &&
        (next.kind === 'load' ||
          (next.kind === 'new' && !next.retry && !next.approach && !next.spot))
      // Jump and service keep the same choice until saved(). Another
      // interruption may already occupy the only recovery slot.
      if (
        (menuChoice || recoveryChoice || rewind) &&
        player.current() &&
        globalThis.location?.pathname === '/play'
      ) {
        // A confirmed switch supersedes the preview even before the first write.
        const commit = next.kind === 'load' ? player.commitId(next.header) : undefined
        rememberContinuedStart(voyage.authority, commit, rewind)
      } else if (restoring || (previous && next.kind === 'new')) clearPendingStart()
      previous?.dispose()
      // The outgoing modal makes the new canvas inert until its owning
      // flight is disposed. Only now can a browser honour the focus call.
      candidate.canvas.focus({ preventScroll: true })
      if (fresh) origin?.voyage.dispose()
      if (previous?.ticket) {
        try {
          await retired(previous.ticket)
          if (!disposed && view === candidate && candidate.ready()) candidate.promote()
        } catch (error) {
          if (!disposed && view === candidate) fail(error)
        }
      }
    } catch (error) {
      // Only location preparation can fall back to Sol. If the renderer
      // fails after reservation, keep the original error and retry path.
      if (location && !lease && !pending.aborted)
        throw new SpotUnavailable('Shared location unavailable', { cause: error })
      throw error
    } finally {
      caller.removeEventListener('abort', relay)
      document.removeEventListener('visibilitychange', conceal)
      if (!candidate || candidate !== view) {
        lifetime.abort()
        if (!candidate && landing) {
          if ('gear' in landing) landing.gear?.dispose()
          landing.map.dispose()
        }
        candidate?.dispose()
        audioTicket?.audio.dispose()
        if (fresh) opened?.voyage.dispose()
        if (lease) {
          // Only unbound reservations can be cancelled. Once bound the
          // renderer owns retirement, including failed initialization.
          if (!candidate) lease.ticket.cancel()
          try {
            await retired(lease.ticket)
            if (!disposed && previous && view === previous) previous.redraw()
          } catch (error) {
            if (!disposed) fail(error)
          }
        }
      }
    }
  }

  signal.addEventListener('abort', dispose, { once: true })
  try {
    await player.autosave.protectExisting(signal)
    if (spot && 'body' in spot) {
      try {
        await exchange({ kind: 'new', mode: 'sandbox', seed: spot.seed, spot }, signal)
      } catch (error) {
        signal.throwIfAborted()
        if (!(error instanceof SpotUnavailable)) throw error
        // A missed catalogue lookup or unsafe approach owns no archive state.
        // Start over with the ordinary seed, never the rejected universe.
        await exchange({ kind: 'new', mode: 'sol', seed: 1 }, signal)
      }
    } else if (spot || intent === 'confirmed') {
      // Observatory, rejected locations and the separately confirmed Earth
      // Return restart have their own entry paths. Never auto-load a save.
      await exchange({ kind: 'new', ...opening }, signal)
    } else {
      const fresh = await continueFlight(
        player,
        signal,
        exchange,
        intent === 'resume' ? undefined : opening,
      )
      if (fresh) await exchange(fresh, signal)
    }
    return { dispose, preserve: () => view?.play.preserve() }
  } catch (error) {
    dispose()
    throw error
  }
}
