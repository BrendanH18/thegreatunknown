import { spotLink } from '../core/spot'
import type {
  Action,
  Dispatch,
  Mode,
  Panel,
  Progression,
  SlotHeader,
  Voyage,
} from '../core/contracts'
import { indexHistory, indexRecords, readHistory } from '../game'
import { saveDetails, type SaveDetails } from '../game/saveDetails'
import type { Service } from '../game/sandbox'
import { createFlightEnd, createFlightMenu, createJournal, type JournalSample } from '../ui'
import { openFlightAccount, type RestoreGuard } from '../ui/flightCloud'
import type { createActions } from './actions'
import type { createAtlasRoute } from './atlasRoute'
import { autopilotFirst } from './autopilot'
import { takeTrip } from './autopilotReload'
import type { Passage } from './journey'
import { canShareOrbit } from './journeyOrbit'
import { trackFlight } from './journeyRecord'
import { flightProgress } from './flightProgress'
import { missionOffice } from './missionOffice'
import { journeyRecovery, ReviewChanged } from './journeyRecovery'
import { serviceFlight } from './journeyService'
import { SceneRefusal } from './sceneBudget'
import { mountSurvey, readSurvey } from './surveyGuide'
import type { Ticks } from './ticks'

const modes: Mode[] = ['sol', 'unknown', 'sandbox']
type Request =
  | Action
  | { type: 'service'; command: Service }
  | { type: 'retryFlight' }
  | { type: 'recoverFlight' }

export async function surveyDetails(voyage: Voyage, id: string, signal: AbortSignal) {
  const body = await voyage.body(id, signal)
  if (body?.id !== id) return null
  if (body.kind !== 'star') return { body }
  // A secondary has physical and spectral data but no travel address.
  if (body.parentId !== null) {
    const primary = await voyage.resolve(body.parentId, signal)
    if (!primary?.available || primary.star.id !== body.parentId) return null
    const star = voyage.system(primary.star).companions.find((child) => child.id === id)
    return star ? { body, star } : null
  }
  const star = await voyage.authority.star(id, signal)
  return star?.id === id ? { body, star } : null
}

function download(blob: Blob, mode: Mode, fingerprint?: string) {
  const suffix = fingerprint ? '-preserved-' + fingerprint : ''
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download =
    'thegreatunknown-' +
    mode +
    suffix +
    (blob.type === 'application/octet-stream' ? '.bin' : '.json')
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
}

function rejection(error: unknown, replaced = false) {
  if (error instanceof ReviewChanged) return 'Copy unavailable or changed · review again'
  if (error instanceof SceneRefusal) return error.message
  if (error instanceof Error) {
    if (error.name === 'PracticeError') return error.message
    if (error.message === 'Station controls unavailable')
      return 'Station download interrupted · retry Load flight'
    if (
      error.message === 'Invalid station berth' ||
      error.message === 'Saved ship does not match the moving berth'
    )
      return 'Cannot verify docking · your current flight is unchanged'
    if (error.message === 'Inconsistent surface walk')
      return 'Cannot verify this walk · your current flight is unchanged'
    if (error.message === 'Surface controls unavailable')
      return 'Surface download interrupted · retry Load flight'
    if (
      error.message === 'Inconsistent landing site' ||
      error.message === 'No surface in this frame'
    )
      return 'Cannot verify this landing site · your current flight is unchanged'
    if (error.name === 'QuotaExceededError')
      return 'Device storage full · export a backup before freeing space'
    if (error.message.startsWith('Voyage changed.'))
      return 'Save changed in another window · review the updated slot'
    if (error.name === 'TimeoutError') return 'No response · check your storage and connection'
    if (error.message === 'Choose a flight in open space') return 'Reach open space to continue'
    if (error.message === 'No safe parking orbit') return 'No safe parking orbit at this star'
  }
  return replaced
    ? 'Could not verify this flight · try again, export a backup or choose another flight'
    : 'Could not verify this flight · keep flying or export a backup'
}

export function connectJourney(
  root: HTMLElement,
  passage: Passage,
  game: Progression,
  t: Ticks,
  actions: ReturnType<typeof createActions>,
  atlas: ReturnType<typeof createAtlasRoute>,
  dispatch: Dispatch,
) {
  const { archive, voyage, generation } = passage
  const { mode, seed } = voyage.authority
  const log = trackFlight(passage, game, t, actions)
  let progress: ReturnType<typeof flightProgress> | undefined
  let interruptedTrip:
    | {
        message: string
        target: typeof t.nav.target
        nodes: typeof t.nav.nodes
        fuel: number
        frame: string
      }
    | undefined
  function observe() {
    log.observe()
    progress?.observe()
    if (interruptedTrip) {
      // Attitude control also consumes fuel. Only thrust that moves
      // the ship changes the trajectory of the remembered trip.
      const { throttle, strafe, lift, surge } = t.nav.controls
      const burn = t.ship.fuel < interruptedTrip.fuel && (throttle || strafe || lift || surge)
      if (
        t.autopilot?.engaged ||
        t.nav.target !== interruptedTrip.target ||
        t.nav.nodes !== interruptedTrip.nodes ||
        burn ||
        t.ship.frameId !== interruptedTrip.frame
      )
        interruptedTrip = undefined
      else interruptedTrip.fuel = t.ship.fuel
    }
  }
  const leaving = {
    warning: (stalled = false) =>
      guard.replacement ? '' : (progress?.leaveWarning(stalled) ?? ''),
    wait: (signal: AbortSignal) => (guard.replacement ? undefined : progress?.wait(signal)),
  }
  const office = missionOffice(
    root,
    voyage,
    t,
    game,
    actions,
    dispatch,
    atlas,
    active,
    () => log.stats().broken,
  )
  const recovery = journeyRecovery(passage, log.checkpoint)
  const guard: RestoreGuard = {
    mode,
    leaving,
    writing: false,
    get revision() {
      return passage.progress?.revision
    },
  }
  let panel: Panel = 'flight'
  let menu: ReturnType<typeof createFlightMenu> | undefined
  let ended: ReturnType<typeof createFlightEnd> | undefined
  let account: AbortController | undefined
  let opening: { reading: ReturnType<typeof readSurvey>; rewind?: SlotHeader } | undefined
  let request: ReturnType<typeof readSurvey>
  let guide: ReturnType<typeof mountSurvey>
  let book: ReturnType<typeof createJournal> | undefined
  let slots: SlotHeader[] = []
  let checkpoint: (SaveDetails & { id: string; mode: Mode }) | undefined
  let records: JournalSample['records'] | undefined
  let history: JournalSample['history']
  let pending: AbortController | undefined
  let servicing = false
  let draining: Promise<void> | undefined
  let busy = false
  let notice = ''
  let disposed = false
  let adopted = false
  let manualPause = true

  function active() {
    return (
      adopted &&
      !disposed &&
      passage.generation === generation &&
      passage.voyage === voyage &&
      !document.hidden &&
      !root.hidden &&
      root.isConnected
    )
  }

  function paint() {
    ended?.update(slots, busy, notice, checkpoint)
    if (menu) {
      menu.update({
        slots,
        mode,
        seed,
        canSave: !t.endCause && !log.saveProblem(),
        ...recovery.sample(busy),
        canTravel: !guard.replacement && !t.ports?.active && !t.endCause && !t.ship.landed,
        busy,
        ...(progress && { autosave: progress.status() }),
        notice: notice || (!t.endCause && !guard.replacement && interruptedTrip?.message) || '',
      })
      if (request && !guard.replacement && !busy && active()) {
        const reading = readSurvey(t, game, actions.read(), voyage, log.problem, request)
        if (reading) guide ??= mountSurvey(root)
        else request = undefined
        guide?.update(reading)
      } else guide?.update()
    }
    if (book && records && (panel === 'codex' || panel === 'upgrades'))
      book.update({
        ...(t.ports && { outfit: t.ports.log.outfit }),
        merit: t.missions?.merit ?? 0,
        records,
        ...(history && { history }),
        resolve,
        notice,
        busy,
        panel,
      })
  }
  function resolve(id: string, signal: AbortSignal) {
    return surveyDetails(voyage, id, signal)
  }

  // A blocked database must not trap the player in a modal. Keep failed
  // slots absent so the menu allows a recovery export, never overwrite.
  async function inspect(signal: AbortSignal) {
    const [result, copy] = await Promise.all([
      Promise.allSettled(
        modes.map((m) =>
          m === mode && !t.endCause ? recovery.inspect(signal) : archive.inspect(m, signal),
        ),
      ),
      ended && passage.player?.autosave.read(signal).catch(() => null),
    ])
    signal.throwIfAborted()
    slots = result.flatMap((s) => (s.status === 'fulfilled' && s.value ? [s.value] : []))
    const current = slots.find((s) => s.mode === mode)
    if (
      !guard.writing &&
      guard.replacement === 'check' &&
      current &&
      current.revision === guard.revision
    )
      delete guard.replacement
    if (current) progress?.inspected(current)
    checkpoint = copy
      ? {
          id: copy.id,
          mode: copy.record.voyage.snapshot.journal.mode,
          ...saveDetails(copy.record, copy.savedAt, copy.approach),
        }
      : undefined
    if (t.endCause)
      return slots.length === modes.length && copy !== null ? '' : 'Some saves are unavailable.'
    return slots.length === modes.length
      ? (progress?.saveNotice() ?? log.saveNotice())
      : slots.length === 0
        ? 'Allow browser storage to autosave your flights'
        : 'Some slots unavailable · try Export or start a new flight'
  }
  async function command(a: Action, signal: AbortSignal) {
    if (a.type === 'prepareRecovery') {
      await recovery.prepare(a.mode, signal)
      return ''
    } else if (a.type === 'recoverVoyage') {
      const written = await recovery.replace(a, signal)
      await progress?.saved(written)
      signal.throwIfAborted()
      slots = slots.filter((s) => s.mode !== mode).concat(written)
      return 'Original preserved · Autosave restored'
    } else if (a.type === 'listPreserved') {
      await recovery.list(a, signal)
      return ''
    } else if (a.type === 'exportPreserved') {
      const blob = await recovery.original(a, signal)
      signal.throwIfAborted()
      download(blob, a.mode, a.fingerprint)
      return 'Preserved copy requested · check your downloads'
    }
    recovery.retire()
    if (a.type === 'new') {
      const previous = slots.find((s) => s.mode === a.mode)
      await passage.exchange(
        {
          kind: 'new',
          ...(previous && { previous }),
          mode: a.mode,
          seed: a.seed,
          ...(a.orbit !== undefined && { orbit: a.orbit }),
          ...(a.approach !== undefined && { approach: a.approach }),
        },
        signal,
      )
    } else if (a.type === 'jump') {
      const id = a.star.id
      if (t.ports?.active || t.ship.landed || !atlas.confirmed(id) || log.problem())
        throw new Error('Stale selection')
      const record = log.snapshot()
      const { snapshot } = record.voyage
      // Resolve again with the flight authority. The menu only supplies
      // an ID and cannot alter the system, insertion or fuel calculation.
      await passage.exchange(
        {
          kind: 'jump',
          id,
          record,
          departure() {
            signal.throwIfAborted()
            const flight = actions.preview()
            if (
              disposed ||
              document.hidden ||
              actions.read().panel !== 'galaxy' ||
              !atlas.confirmed(id) ||
              flight.time !== snapshot.time ||
              flight.ship.fuel !== snapshot.ship.fuel ||
              game.journal.upgrades.jump !== snapshot.journal.upgrades.jump ||
              game.journal.cooldown !== snapshot.journal.cooldown ||
              log.problem()
            )
              throw new Error('Departure no longer confirmed')
            return flight
          },
        },
        signal,
      )
    } else if (a.type === 'backupVoyage') {
      const blob = await archive.exportCopy(a.mode, signal)
      signal.throwIfAborted()
      if (!blob) return 'No backup available'
      download(blob, a.mode)
      return 'Export requested · check your downloads'
    } else if (a.type === 'resumeVoyage') {
      const expected = slots.find((s) => s.mode === a.mode)
      if (!expected) throw new Error('Unknown slot')
      // Keep the archive's byte-level selection from the confirmed write.
      // A different revision requires a fresh, explicit row review.
      const saved = guard.replacement
      const header =
        saved && saved !== 'check' && saved.mode === a.mode && saved.revision === expected.revision
          ? saved
          : expected
      await passage.exchange(
        { kind: 'load', header, ...(a.checkpoint && { checkpoint: true }) },
        signal,
      )
    }
    return ''
  }

  function requestService(command: Service) {
    if (
      disposed ||
      busy ||
      pending ||
      guard.replacement ||
      guard.writing ||
      document.hidden ||
      mode !== 'sandbox'
    )
      return
    if (t.ports?.active) {
      notice = t.ports.attached ? 'Depart the station first' : 'Close station controls first'
      paint()
      return
    }
    if (draining) {
      notice = 'Wait for the previous request to finish'
      paint()
      return
    }
    run({ type: 'service', command })
  }

  function run(a?: Request) {
    if (busy || disposed) return
    // The recovery card can restart immediately, even if device storage
    // is still opening. An actual transfer continues to own all controls.
    if (ended) pending?.abort()
    const owner = new AbortController()
    pending = owner
    servicing = a?.type === 'service'
    busy = !ended || !!a
    notice =
      a?.type === 'new' && a.approach
        ? 'Checking terrain…'
        : a?.type === 'new' ||
            a?.type === 'resumeVoyage' ||
            a?.type === 'retryFlight' ||
            a?.type === 'recoverFlight'
          ? 'Preparing flight…'
          : ended
            ? 'Checking saves…'
            : ''
    paint()
    const task = settle(owner, draining, a).finally(() => {
      if (draining === task) draining = undefined
    })
    draining = task
  }

  async function settle(owner: AbortController, previous?: Promise<void>, a?: Request) {
    const switching = a?.type === 'new' || a?.type === 'resumeVoyage'
    // The archive releases its per-mode lock in a finally block. A list
    // can be closed and reopened in the very same browser event.
    if (previous) await previous
    if (owner.signal.aborted) return
    // Bound the operation, not the pilot's time to read the offer. A
    // successful review keeps this signal live until its ticket is retired.
    const deadline = new AbortController()
    const timer = window.setTimeout(
      () => deadline.abort(new DOMException('No response', 'TimeoutError')),
      a ? 60000 : 15000,
    )
    const signal = AbortSignal.any([owner.signal, deadline.signal])
    try {
      // Live switches already waited in their cancellable confirmation.
      // Keep New flight reachable if the active slot never releases.
      if (progress && !switching) {
        if (!a)
          await leaving.wait(AbortSignal.any([signal, AbortSignal.timeout(5000)]))?.catch(() => {})
        else await leaving.wait(signal)
        signal.throwIfAborted()
      }
      let text: string
      // Try again can cancel the initial inspection. Protect the copy even
      // when the pilot leaves the crash card before it finishes opening.
      if (
        t.endCause &&
        (a?.type === 'retryFlight' || a?.type === 'new' || a?.type === 'resumeVoyage')
      )
        await passage.player?.autosave.protectExisting(signal)
      if (a?.type === 'recoverFlight') {
        const autosave = await passage.player?.autosave.read(signal)
        if (!autosave || autosave.id !== checkpoint?.id) throw new ReviewChanged()
        await passage.exchange({ kind: 'recover', autosave }, signal)
        text = ''
      } else if (a?.type === 'retryFlight') {
        await passage.exchange(
          { ...(passage.retry ?? { kind: 'new', mode, seed }), retry: true },
          signal,
        )
        text = ''
      } else if (a?.type === 'service') {
        const ownsMenu = () => {
          const held = recovery.sample(false)
          return (
            adopted &&
            !disposed &&
            pending === owner &&
            busy &&
            !!menu &&
            panel === 'menu' &&
            !held.recovery &&
            !held.preserved
          )
        }
        text = await serviceFlight(
          a.command,
          passage,
          game,
          t,
          actions,
          log,
          manualPause,
          ownsMenu,
          signal,
        )
      } else text = a ? await command(a, signal) : await inspect(signal)
      if (!owner.signal.aborted) notice = text
    } catch (error) {
      if (owner.signal.aborted) return
      notice = ended
        ? !a
          ? 'Saves are unavailable.'
          : a.type === 'retryFlight'
            ? 'Could not restart. Try again or choose a new flight.'
            : error instanceof ReviewChanged
              ? 'Autosave changed. Review the available flights.'
              : 'Could not load the save. Check Saved flights or try again.'
        : a?.type === 'service'
          ? 'Service cancelled · original flight retained'
          : rejection(signal.aborted ? signal.reason : error, !!guard.replacement)
      if (a?.type === 'jump') {
        actions.dispatch({ type: 'panel', panel: 'flight' })
        const reason =
          error instanceof SceneRefusal ||
          signal.aborted ||
          (error instanceof RangeError && error.message === 'No safe parking orbit')
            ? notice
            : 'No fuel spent · review the route again'
        actions.note('Jump cancelled · ' + reason, 'alert')
      } else if (
        a?.type === 'recoverFlight' ||
        a?.type === 'resumeVoyage' ||
        a?.type === 'prepareRecovery' ||
        a?.type === 'recoverVoyage'
      ) {
        slots = []
        checkpoint = undefined
        await inspect(AbortSignal.any([owner.signal, AbortSignal.timeout(15000)])).catch(() => {})
      }
    } finally {
      window.clearTimeout(timer)
      if (pending === owner && !disposed && (servicing || !owner.signal.aborted)) {
        const cancelled = servicing && owner.signal.aborted
        servicing = false
        pending = undefined
        busy = false
        if (cancelled) notice = 'Service cancelled · original flight retained'
        if (cancelled && !document.hidden && !slots.length) run()
        else paint()
      }
    }
  }

  async function showRecords(signal: AbortSignal) {
    // Yield once for the panel change. Index only while paused, never
    // once per tick. A missing history cannot license any new facts.
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0))
    if (signal.aborted) return
    try {
      records = indexRecords(game.journal)
      paint()
      const evidence = await readHistory(log.snapshot().voyage, voyage.authority, signal)
      if (signal.aborted) return
      history = indexHistory(evidence)
    } catch {
      if (signal.aborted) return
      if (!records) {
        actions.dispatch({ type: 'panel', panel: 'flight' })
        actions.note('Journal unavailable', 'alert')
        return
      }
      if (!notice) notice = 'Visit history unavailable'
    }
    paint()
  }

  function withdraw() {
    pending?.abort()
    // Keep the menu pause through cancellation, even if GPU retirement
    // outlives the abort event. Only this owner's finally can release it.
    if (servicing && !disposed) return
    pending = undefined
    busy = false
    notice = ''
    recovery.retire()
  }
  function close() {
    withdraw()
    account?.abort()
    account = undefined
    recovery.clear()
    slots = []
    checkpoint = undefined
    document.removeEventListener('visibilitychange', visibility)
    guide?.dispose()
    guide = undefined
    request = undefined
    opening = undefined
    menu?.dispose()
    menu = undefined
    ended?.dispose()
    ended = undefined
    book?.dispose()
    book = records = history = undefined
  }
  function visibility() {
    if (!menu && !ended) return
    if (document.hidden) {
      withdraw()
      slots = []
      checkpoint = undefined
      recovery.clear()
      paint()
    } else void run()
  }
  function handle(a: Action) {
    if (disposed) return true
    // Account and Flights share the pause. Only a scene exchange may
    // resume play once this scene no longer owns its device save.
    if (guard.writing) return true
    if (
      guard.replacement &&
      ((a.type === 'panel' && a.panel !== 'menu') ||
        a.type === 'prepareRecovery' ||
        a.type === 'recoverVoyage')
    )
      return true
    const visible = actions.read().panel
    if (visible === 'flight' && t.endCause && !(a.type === 'panel' && a.panel === 'menu'))
      return true
    // Before the first panel frame, Escape still reaches the flight keys.
    // Follow the usual exit path so the previous pause and focus survive.
    // Once presented, the dialog owns Escape (including nested prompts).
    if (a.type === 'pause' && panel === 'flight' && visible !== 'flight') {
      dispatch({ type: 'panel', panel: 'flight' })
      return true
    }
    if (servicing && a.type === 'panel') {
      withdraw()
      return true
    }
    // Opening the first panel masks the pilot's own pause until return.
    if (visible === 'flight' && a.type === 'panel') manualPause = t.nav.paused
    // Choosing Flights pauses the ship, clears input and cancels any scan.
    // Capture the committed decision before dispatch makes those changes.
    if (a.type === 'panel' && a.panel !== visible) {
      opening = undefined
      // Back can be followed by a flight shortcut before the next frame.
      // Close the dialog before restoring keyboard focus to the canvas.
      if (visible === 'missions' && panel === 'missions' && a.panel === 'flight') {
        close()
        panel = 'flight'
      }
      if (a.panel === 'menu') {
        const eligible = visible === 'flight' && !t.endCause && mode !== 'sandbox' && active()
        opening = {
          reading: eligible ? readSurvey(t, game, actions.read(), voyage, log.problem) : undefined,
        }
      }
      if (visible === 'menu') {
        request = undefined
        guide?.update()
      }
    }
    if (visible === 'flight' && a.type === 'collect') {
      // The next event can change target or pause before the next frame.
      // Attribute the sample while the accepted action is still current.
      actions.dispatch(a)
      observe()
      return true
    }
    if (a.type === 'panel' && visible === 'menu' && a.panel === 'menu') {
      withdraw()
      paint()
      return true
    }
    if (a.type === 'panel' && visible !== a.panel && (visible === 'galaxy' || visible === 'menu')) {
      // Escape and G can return to galaxy before update sees flight.
      // Release the cancelled jump now. A retry still waits for it to drain.
      if (visible === 'galaxy') withdraw()
      else pending?.abort()
      recovery.clear()
    }
    if (
      (visible === 'menu' &&
        (a.type === 'resumeVoyage' ||
          a.type === 'backupVoyage' ||
          a.type === 'prepareRecovery' ||
          a.type === 'recoverVoyage' ||
          a.type === 'listPreserved' ||
          a.type === 'exportPreserved' ||
          a.type === 'new')) ||
      (visible === 'galaxy' && a.type === 'jump')
    ) {
      if (!document.hidden) void run(a)
      return true
    }
    if (
      (visible === 'codex' || visible === 'upgrades') &&
      book &&
      (a.type === 'rename' || a.type === 'upgrade')
    ) {
      if (a.type === 'upgrade' && t.autopilot?.busy)
        notice = autopilotFirst(t.autopilot.display, 'before upgrading')
      else if (a.type === 'upgrade' && t.planning.display.guidance)
        notice = 'Finish or abort the burn before upgrading'
      else {
        actions.dispatch(a)
        observe()
        notice = actions.read().message
        records = indexRecords(game.journal)
      }
      paint()
      return true
    }
    return false
  }
  function update(next: Panel, seconds = 0) {
    if (disposed) return
    observe()
    if (next === 'flight') office?.hint(seconds)
    // A close and a new request may both arrive before the next render.
    // Retire the first menu, including its pending archive inspection.
    if (panel === next && !opening && !(next === 'flight' && t.endCause && !ended)) return
    const incoming = opening
    close()
    panel = next
    if (panel === 'flight' && t.endCause) {
      const { primary, sources } = t.current()
      const primaryBody = primary.body
      const landingRetry = passage.retry?.approach
        ? passage.retry.approach.bodyId
        : passage.retry?.spot?.site
          ? passage.retry.spot.body
          : undefined
      // The crash can happen on another world than the landing it restarts.
      const site = sources.find((s) => s.body.id === landingRetry)?.body.name
      const retryNote =
        landingRetry &&
        `Restart above the same ${site ? site + ' ' : ''}landing site with a fresh ship and journal.`
      ended = createFlightEnd(
        root,
        t.endCause,
        primaryBody.name,
        t.ship.integrity,
        mode,
        {
          retry: () => run({ type: 'retryFlight' }),
          recover: () => run({ type: 'recoverFlight' }),
          load: (mode, checkpoint) =>
            run({ type: 'resumeVoyage', mode, ...(checkpoint && { checkpoint }) }),
          start: () => dispatch({ type: 'panel', panel: 'menu' }),
        },
        passage.player?.details,
        passage.player?.hasCheckpoint,
        retryNote,
      )
      document.addEventListener('visibilitychange', visibility)
      void run()
    } else if (panel === 'missions' && office) {
      pending = new AbortController()
      void office.open(pending.signal)
    } else if (panel === 'account') {
      if (!passage.player?.configured) {
        dispatch({ type: 'panel', panel: 'flight' })
        return
      }
      account = new AbortController()
      const { signal } = account
      const player = passage.player
      const show = () => {
        if (!signal.aborted && actions.read().panel === 'account')
          openFlightAccount(root, player, mode, dispatch, signal, guard)
      }
      // Account controls remain reachable even if local storage stalls.
      void Promise.resolve(
        progress?.wait(AbortSignal.any([signal, AbortSignal.timeout(5000)])),
      ).then(show, show)
    } else if (panel === 'menu') {
      request = incoming?.reading
      const site = t.landing?.shareSite()
      const body = t.ship.frameId
      const spot =
        site || canShareOrbit(passage.system, body)
          ? {
              getLink: () => spotLink(location.origin, { seed, body, ...(site && { site }) }),
              description: site
                ? 'Share this landing approach in Sandbox'
                : 'Share an orbit around this body in Sandbox',
            }
          : undefined
      menu = createFlightMenu(
        root,
        dispatch,
        mode === 'sandbox' && !t.endCause ? requestService : undefined,
        passage.player
          ? { player: passage.player, refresh: () => run(), ...(!t.endCause && { guard }) }
          : undefined,
        t.endCause ? undefined : spot,
        !!t.endCause,
        leaving.warning,
        incoming?.rewind,
      )
      document.addEventListener('visibilitychange', visibility)
      void run()
    } else if (panel === 'codex' || panel === 'upgrades') {
      book = createJournal(root, dispatch)
      pending = new AbortController()
      void showRecords(pending.signal)
    }
  }
  return {
    handle,
    update,
    stationCheckpoint: {
      available() {
        const slot = passage.progress
        return !!(
          slot?.header?.revision &&
          !slot.replacing &&
          !slot.unreadable &&
          passage.player?.hasCheckpoint(slot.header) &&
          passage.player.current() &&
          progress?.surveySave() !== 'stale'
        )
      },
      review() {
        const header = passage.progress?.header
        if (!header || !active() || !t.ports?.active || t.nav.paused) return
        dispatch({ type: 'panel', panel: 'menu' })
        if (opening) opening.rewind = header
      },
    },
    adopt() {
      const checkpoint = !!(
        passage.departure ||
        passage.serviceNotice ||
        (!passage.initial &&
          !passage.record &&
          !passage.preview &&
          !passage.shared &&
          !passage.landing)
      )
      const freshOrbit = !passage.record && !passage.landing && !passage.departure
      log.adopt()
      adopted = true
      // A preview must not claim storage. Keep its small initial orbit in
      // memory until the pilot makes the first actual change.
      if (freshOrbit && passage.progress && !log.problem()) passage.progress.launch = log.snapshot()
      const { player, progress: slot } = passage
      if (player && slot)
        passage.startAutosave = () => {
          progress = flightProgress(
            player,
            t,
            game,
            log,
            (message) => actions.note(message, 'alert'),
            passage,
            slot,
            checkpoint,
          )
          actions.watchSurveySave(progress.surveySave, progress.saveWhen)
        }
      if (passage.serviceNotice) actions.note(passage.serviceNotice)
      const trip = player && takeTrip(player, voyage.authority)
      const offline = player?.status() === 'offline'
      if (trip && passage.initial && !passage.rewound && (passage.recovered || passage.resumed)) {
        const message = 'Autopilot off · Re-engage “' + trip + '” to continue'
        interruptedTrip = {
          message,
          target: t.nav.target,
          nodes: t.nav.nodes,
          fuel: t.ship.fuel,
          frame: t.ship.frameId,
        }
        actions.note((offline ? 'Offline · ' : '') + message, 'alert', 10)
      } else if ((passage.recovered || passage.resumed) && offline)
        actions.note(
          passage.recovered
            ? 'Offline · Flight recovered on this device'
            : 'Offline · Resumed this device’s save',
        )
      else if (passage.recovered) actions.note('Flight recovered')
      else if (passage.rewound) actions.note('Earlier checkpoint loaded')
      else if (passage.resumed) actions.note('Saved flight resumed')
    },
    switched: log.switched,
    observe,
    leaving,
    preserve: () => progress?.preserve(),
    missions: office?.stats,
    stats: () => ({
      ...log.stats(),
      ...archive.stats(),
      ...progress?.stats(),
      busy,
      ...(passage.player && { sync: passage.player.status() }),
    }),
    dispose() {
      disposed = true
      progress?.dispose()
      close()
      office?.dispose()
      log.dispose()
    },
  }
}
