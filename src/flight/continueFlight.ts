import type { FlightPlayer } from '../cloud/player'
import { flightDate, saveModes } from '../core/cloudProtocol'
import type { Mode, SlotHeader } from '../core/contracts'
import { followsCommit, type Autosave } from '../game/autosave'
import { saveDetails, type SaveDetails } from '../game/saveDetails'
import { checkCloud, chooseFlight } from '../ui/chooseFlight'

export type SavedFlight =
  | { kind: 'load'; header: SlotHeader; checkpoint?: true }
  | { kind: 'recover'; autosave: Autosave; previous?: SlotHeader }

export interface OpeningChoice extends SaveDetails {
  mode: Mode
  source: 'device' | 'autosave' | 'cloud'
  replaces?: boolean
  /** A stale recovery, unrelated device flight or offline fork needs a choice. */
  review?: boolean
  load(): Promise<SavedFlight>
}

// Revision and simulation time are both local to a single voyage. A clock
// from a different flight, or a higher revision, cannot break a tie.
export function recentFlights(choices: OpeningChoice[]) {
  choices.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0))
  const [first, second] = choices
  if (!first || choices.some((choice) => choice.review)) return
  if (!second) return first
  if (choices.some((choice) => choice.savedAt === undefined)) return
  if (first.savedAt !== second.savedAt) return first
}

async function available(
  player: FlightPlayer,
  signal: AbortSignal,
  afterFailure = false,
  retried = false,
): Promise<{ choices: OpeningChoice[]; notice: string; signIn?: () => void }> {
  const choices: OpeningChoice[] = []
  let notice = ''
  function unreadable(error: unknown) {
    // Private browsing can deny storage outright. Keep guest play usable.
    if (
      !(error instanceof DOMException && error.name === 'SecurityError') &&
      !(error instanceof ReferenceError)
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
  for (const mode of saveModes) {
    const header = await player.archive.inspect(mode, lookup).catch(unreadable)
    if (header) inspected.set(mode, header)
    if (!header?.revision) continue
    choices.push({
      mode,
      source: 'device',
      ...player.details(header),
      load: async () => ({ kind: 'load', header }),
    })
  }
  const autosave = await checkpoint
  if (autosave) {
    const { mode } = autosave.record.voyage.snapshot.journal
    const previous = inspected.get(mode)
    const review =
      autosave.baseRevision === undefined
        ? !!previous?.revision
        : autosave.baseRevision !== previous?.revision &&
          !followsCommit(autosave, previous, player.commitId)
    if (!review) supersede(mode)
    choices.push({
      mode,
      source: 'autosave',
      review,
      ...saveDetails(autosave.record, autosave.savedAt, autosave.approach),
      // Another tab can replace or clear the copy while the choices are open.
      async load() {
        const current = await player.autosave.read(
          AbortSignal.any([signal, AbortSignal.timeout(15000)]),
        )
        if (current?.id !== autosave.id) throw new Error('Autosave changed')
        return { kind: 'recover', autosave: current, ...(previous && { previous }) }
      },
    })
  }
  signal.throwIfAborted()
  const sync = player.initialSync()
  if (sync && !(await checkCloud(sync, signal))) return { choices, notice }
  if (player.signedIn && !choices.length) {
    const status = player.status()
    if (status === 'signIn')
      return {
        choices,
        notice: 'Sign in again to check your cloud saves, or start a new flight on this device.',
        signIn: player.openAccount,
      }
    if (['offline', 'wait', 'pending'].includes(status))
      notice ||= 'Could not check your cloud saves. Try again or start a new flight on this device.'
  }
  for (const mode of saveModes) {
    const head = player.history(mode)[0]
    if (!head || !['available', 'conflict'].includes(player.attention(mode) ?? '')) continue
    const state = await player
      .state(mode, AbortSignal.any([signal, AbortSignal.timeout(5000)]))
      .catch(unreadable)
    if (!state || state.base === head.id) continue
    // Another tab saved during the check. Review that copy, not the older one.
    if (!retried && inspected.has(mode) && inspected.get(mode)?.revision !== state.revision)
      return available(player, signal, afterFailure, true)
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
  return { choices, notice }
}

export async function continueFlight(
  player: FlightPlayer,
  signal: AbortSignal,
  exchange: (next: SavedFlight, signal: AbortSignal) => Promise<void>,
) {
  const status = document.querySelector<HTMLElement>('#status')!
  let failed = false
  while (player.current()) {
    status.textContent = 'Checking saved flights…'
    const { choices, notice, signIn } = await available(player, signal, failed)
    signal.throwIfAborted()
    if (!player.current()) break
    const message = failed
      ? 'Could not load that flight. Try again or choose another flight.'
      : notice
    if (!message && !choices.length) return false
    const recent = recentFlights(choices)
    const choice = (!message && recent) || (await chooseFlight(choices, message, signal, signIn))
    if (!player.current()) break
    if (choice === 'retry') {
      failed = false
      void player.refresh()
      continue
    }
    if (!choice) return false
    status.textContent =
      choice.source === 'autosave' ? 'Recovering flight…' : 'Loading saved flight…'
    try {
      const next = await choice.load()
      signal.throwIfAborted()
      if (!player.current()) break
      await exchange(next, signal)
      return true
    } catch {
      signal.throwIfAborted()
      failed = true
    }
  }
  throw new Error('Pilot changed')
}
