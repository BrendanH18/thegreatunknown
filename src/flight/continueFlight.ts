import type { FlightPlayer } from '../cloud/player'
import { flightDate, isFutureFlight, saveModes } from '../core/cloudProtocol'
import type { Mode, SlotHeader } from '../core/contracts'
import {
  clearStartCommit,
  readStartCommit,
  rememberContinuedStart,
  type FlightStart,
} from '../core/flightStart'
import { ArchiveConflict } from '../game/archiveStorage'
import { followsCommit, type Autosave } from '../game/autosave'
import { saveDetails, type SaveDetails } from '../game/saveDetails'
import { checkCloud, chooseFlight } from '../ui/chooseFlight'

const defaultStart: FlightStart = { mode: 'sol', seed: 1 }

export type SavedFlight =
  | {
      kind: 'load'
      header: SlotHeader
      checkpoint?: true
      archiveInterruption?(signal: AbortSignal): Promise<void>
    }
  | { kind: 'recover'; autosave: Autosave; previous?: SlotHeader }

// A second tab can finish saving while the chooser or its new view opens.
export class RecoveryChanged extends Error {}
class PreservationFailed extends Error {}

export interface OpeningChoice extends SaveDetails {
  mode: Mode
  /** Distant start from the slot header, interruption journal or cloud archive header. */
  seed?: number
  source: 'device' | 'autosave' | 'cloud'
  /** Only local writes for the requested mode and seed can match this entry. */
  startCommit?: string | undefined
  replaces?: boolean
  /** A stale recovery, unrelated device flight or offline fork needs a choice. */
  review?: boolean
  /** Only the device flight paired with a displayed interruption has this choice. */
  keepCurrent?(): Promise<SavedFlight>
  load(): Promise<SavedFlight>
}

// Use one clock reading for both the decision and the chooser, without
// changing the original save dates.
function futureFlights(choices: OpeningChoice[]) {
  const now = Date.now()
  return choices.filter((choice) => isFutureFlight(choice.savedAt, now))
}

// Put reliable dates first for keyboard focus. Neither revision nor
// simulation time can establish the order of two different flights.
export function recentFlights(choices: OpeningChoice[], future = futureFlights(choices)) {
  const date = (choice: OpeningChoice) => (future.includes(choice) ? 0 : (choice.savedAt ?? 0))
  choices.sort((a, b) => date(b) - date(a))
  const [first, second] = choices
  if (!first || choices.some((choice) => choice.review)) return
  if (!second) return first
  // A local commit without a play date is a file import. Keep its Load
  // action, but don't let it displace a dated flight. Unmarked legacy
  // saves can still be newer, so they need the original chooser.
  if (
    future.length ||
    choices.some((choice) => !choice.savedAt && !(choice.source === 'device' && choice.startCommit))
  )
    return
  if (first.savedAt !== second.savedAt) return first
}

async function available(
  player: FlightPlayer,
  signal: AbortSignal,
  requested?: FlightStart,
  afterFailure = false,
  retried = false,
): Promise<{
  choices: OpeningChoice[]
  notice: string
  signIn?: () => void
  previous: SlotHeader | null
}> {
  const choices: OpeningChoice[] = []
  const only = requested?.mode
  let notice = ''
  function unreadable(error: unknown) {
    // Private browsing can deny storage outright. Keep guest play usable.
    if (
      player.signedIn ||
      (!(error instanceof DOMException && error.name === 'SecurityError') &&
        !(error instanceof ReferenceError))
    )
      notice = 'Some saves could not be opened. You can export device saves from Flights.'
    return undefined
  }
  const lookup = AbortSignal.any([signal, AbortSignal.timeout(15000)])
  const checkpoint = player.autosave.read(lookup).catch(unreadable)
  const inspected = new Map<Mode, SlotHeader>()
  // A linked interruption supersedes its parent even when the system
  // clock moved backwards. Keep all copies available on failed verification.
  function supersede(mode: Mode) {
    if (afterFailure) return
    const local = choices.findIndex((choice) => choice.mode === mode && choice.source === 'device')
    if (local >= 0) choices.splice(local, 1)
  }
  // Inspect one at a time so three large archives never coexist in memory.
  const modes = only ? [only] : saveModes
  for (const mode of modes) {
    const header = await player.archive.inspect(mode, lookup).catch(unreadable)
    if (header) inspected.set(mode, header)
    if (!header?.revision) continue
    choices.push({
      mode,
      source: 'device',
      ...((!requested || header.seed === requested.seed) && {
        startCommit: player.commitId(header),
      }),
      ...(mode === 'unknown' && header.seed !== null && { seed: header.seed }),
      ...player.details(header),
      load: async () => ({ kind: 'load', header }),
    })
  }
  const autosave = await checkpoint
  let completedExit: string | undefined
  // A second tab can resolve the conflict while this chooser is open.
  // Recheck the key before carrying a now-empty reservation into flight.
  if (!autosave && player.autosave.reserved === 'existing')
    await player.autosave.protectExisting(signal)
  if (autosave && (!only || autosave.record.voyage.snapshot.journal.mode === only)) {
    const { mode, seed } = autosave.record.voyage.snapshot.journal
    const previous = inspected.get(mode)
    const committed = followsCommit(autosave, previous, player.commitId)
    if (committed && requested?.seed === seed && previous?.seed === seed)
      completedExit = autosave.pendingCommit
    const review =
      autosave.baseRevision === undefined
        ? !!previous?.revision
        : autosave.baseRevision !== previous?.revision && !committed
    if (!review) supersede(mode)
    const device = choices.find((choice) => choice.mode === mode && choice.source === 'device')
    if (device && previous) {
      device.keepCurrent = async () => ({
        kind: 'load',
        header: previous,
        async archiveInterruption(pending) {
          try {
            await player.autosave.keepCurrent(
              previous,
              autosave,
              AbortSignal.any([pending, AbortSignal.timeout(15000)]),
            )
          } catch (error) {
            if (error instanceof ArchiveConflict) throw new RecoveryChanged()
            throw new PreservationFailed()
          }
        },
      })
    }
    choices.push({
      mode,
      source: 'autosave',
      ...(requested && seed === requested.seed && { startCommit: autosave.pendingCommit }),
      ...(mode === 'unknown' && { seed }),
      review,
      ...saveDetails(autosave.record, autosave.savedAt, autosave.approach),
      // Another tab can replace or clear the copy while the choices are open.
      async load() {
        const current = await player.autosave.read(
          AbortSignal.any([signal, AbortSignal.timeout(15000)]),
        )
        if (current?.id !== autosave.id) throw new RecoveryChanged()
        return { kind: 'recover', autosave: current, ...(previous && { previous }) }
      },
    })
  }
  signal.throwIfAborted()
  // Pin even an empty slot to the inspection done before the choice. Never
  // take ownership of a newer save that arrived while a prompt was open.
  const previous = inspected.get(only ?? 'sol') ?? null
  const sync = player.initialSync()
  const fallback = choices.length ? undefined : (requested ?? defaultStart)
  if (sync && !(await checkCloud(sync, signal, fallback, !!notice)))
    return { choices, notice, previous }
  // A remembered pilot selects a device archive even after sign-in expires.
  // Until we can check the cloud, that archive may be behind another device.
  if (player.signedIn) {
    const status = player.status()
    // A reload after this entry's own committed interruption resumes local
    // play. Fresh requests and Continue still need the offline warning.
    const exit = completedExit && readStartCommit()
    if (
      status === 'offline' &&
      (!requested || (exit && !exit.continued && exit.id === completedExit)) &&
      !afterFailure &&
      !notice &&
      !modes.some((mode) => player.attention(mode)) &&
      recentFlights(choices)
    )
      return { choices, notice, previous }
    if (['signIn', 'offline', 'wait', 'pending'].includes(status)) {
      const reason =
        status === 'signIn'
          ? 'Cloud sync is paused. Sign in again to check your cloud saves.'
          : 'Could not confirm your latest cloud saves.'
      const local = choices.length
        ? 'You can play offline, but this device may have older progress.'
        : notice
          ? 'Review the device storage warning before starting a flight.'
          : 'You can start a new flight on this device.'
      notice = [notice, reason, local].filter(Boolean).join(' ')
      if (status === 'signIn') return { choices, previous, notice, signIn: player.openAccount }
    }
  }
  for (const mode of modes) {
    const head = player.history(mode)[0]
    if (!head || !['available', 'conflict'].includes(player.attention(mode) ?? '')) continue
    const state = await player
      .state(mode, AbortSignal.any([signal, AbortSignal.timeout(5000)]))
      .catch(unreadable)
    if (!state || state.base === head.id) continue
    // Another tab saved during the check. Review that copy, not the older one.
    if (!retried && inspected.has(mode) && inspected.get(mode)?.revision !== state.revision)
      return available(player, signal, requested, afterFailure, true)
    // A clean device based on an older cloud receipt can follow its next
    // version. Offline changes or unrelated copies always need a decision.
    const review =
      !!state.pending ||
      (!!state.revision && !state.base) ||
      choices.some((choice) => choice.mode === mode && choice.source === 'autosave')
    // Keep the local flight visible if the cloud version could not be
    // downloaded or verified. A failed fetch never consumes the device copy.
    if (!review) supersede(mode)
    const savedAt = flightDate(head)
    choices.push({
      mode,
      source: 'cloud',
      ...(mode === 'unknown' && { seed: head.seed }),
      review,
      ...(savedAt && { savedAt }),
      ...(head.preview && { preview: head.preview }),
      replaces: !!state.revision && (review || afterFailure),
      async load() {
        if (player.history(mode)[0]?.id !== head.id) throw new Error('Cloud save changed')
        const offer = player.fromCloud(mode, state, head)
        return { kind: 'load', header: await offer.apply(signal) }
      },
    })
  }
  return { choices, notice, previous }
}

// Ordinary entry follows the latest unambiguous save. A requested start
// checks only its own slot. A refresh can follow an exact exit write or
// continued device save, subject to the same checks during adoption.
export async function continueFlight(
  player: FlightPlayer,
  signal: AbortSignal,
  exchange: (next: SavedFlight, signal: AbortSignal) => Promise<void>,
  requested?: FlightStart,
): Promise<(FlightStart & { kind: 'new'; previous: SlotHeader | null }) | undefined> {
  const status = document.querySelector<HTMLElement>('#status')!
  const start = requested ?? defaultStart
  let failure = ''
  while (player.current()) {
    status.textContent = 'Checking saved flights…'
    const { choices, notice, signIn, previous } = await available(
      player,
      signal,
      requested,
      !!failure,
    )
    signal.throwIfAborted()
    if (!player.current()) break
    const message = [failure, notice].filter(Boolean).join(' ')
    const fresh = { kind: 'new' as const, ...start, previous }
    const future = futureFlights(choices)
    const recent = recentFlights(choices, future)
    const startCommit = requested && readStartCommit()
    const matches =
      startCommit &&
      recent?.startCommit === startCommit.id &&
      (!startCommit.continued ||
        (recent.source === 'device' &&
          !future.length &&
          !player.attention(start.mode) &&
          (!startCommit.checkpoint || (previous && player.hasCheckpoint(previous)))))
    const automatic = !message && (!requested || matches) && recent
    // Consume exit IDs once. An interrupted reload may recheck Continue,
    // but opening a new decision must retire it even if the pilot cancels.
    if (startCommit && (!automatic || !startCommit.continued)) clearStartCommit()
    if (!message && !choices.length) return fresh
    const choice =
      automatic ||
      (await chooseFlight(choices, message, signal, signIn, {
        future,
        start,
        previous: previous?.revision
          ? {
              ...player.details(previous),
              ...(previous.mode === 'unknown' && previous.seed !== null && { seed: previous.seed }),
            }
          : undefined,
        backup:
          !!previous?.revision &&
          (await player
            .hasBackup(start.mode, AbortSignal.any([signal, AbortSignal.timeout(3000)]))
            .catch(() => undefined)),
      }))
    signal.throwIfAborted()
    if (!player.current()) break
    if (choice === 'retry') {
      failure = ''
      void player.refresh()
      continue
    }
    if (!choice) {
      // Catch another tab's completed save while we can still show the
      // new details. Keep the original proof for races after this check.
      if (previous) {
        const current = await player.archive
          .inspect(start.mode, AbortSignal.any([signal, AbortSignal.timeout(5000)]))
          .catch(() => undefined)
        signal.throwIfAborted()
        if (!player.current()) break
        if (current?.revision !== previous.revision) {
          failure = current
            ? 'This save changed while you were choosing. Check the updated flight before starting over.'
            : 'Could not check the save again. Try again before starting over.'
          continue
        }
      }
      status.textContent = 'Preparing flight…'
      return fresh
    }
    status.textContent =
      choice.source === 'autosave' ? 'Recovering flight…' : 'Loading saved flight…'
    try {
      const next = await choice.load()
      signal.throwIfAborted()
      if (!player.current()) break
      // Only the unchanged device write can select its earlier orbit.
      // The archive still checks the checkpoint digest and flight on read.
      if (automatic && startCommit?.checkpoint && next.kind === 'load') next.checkpoint = true
      await exchange(next, signal)
      if (
        requested &&
        (!automatic || startCommit?.continued) &&
        next.kind === 'load' &&
        !next.checkpoint &&
        next.header.seed !== null &&
        player.current()
      ) {
        // Use the flight actually chosen, which may have a different seed
        // from the launch link. Only adoption verifies the selected header.
        const { mode, seed } = next.header
        const commit = choice.source === 'device' ? player.commitId(next.header) : undefined
        rememberContinuedStart({ mode, seed }, commit)
      }
      return
    } catch (error) {
      signal.throwIfAborted()
      if (error instanceof RecoveryChanged)
        failure = 'The autosave changed in another tab. Review the available flights.'
      else if (error instanceof ArchiveConflict)
        failure = 'The saved flight changed in another tab. Review the available flights.'
      else if (error instanceof PreservationFailed)
        failure =
          'Could not archive the interrupted flight. Check device storage or continue without archiving.'
      else failure = 'Could not load that flight. Try again or choose another flight.'
    }
  }
  throw new Error('Pilot changed')
}
