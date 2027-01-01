import type { Dispatch, Mode, SlotHeader } from '../core/contracts'
import { isMode, saveModes, transferTimeoutMs, type CloudSave } from '../core/cloudProtocol'
import { clearPendingStart } from '../core/flightStart'
import { statusText, type FlightPlayer, type TransferOffer } from '../cloud/player'
import { configuration, connectClerk, selectedPlayer, SessionChanged } from '../cloud/clerk'
import { BackupPreservationError } from '../game/archiveRecovery'
import { ArchiveConflict } from '../game/archiveStorage'
import styles from './flightCloud.css?inline'
import menuStyles from './flightMenu.css?inline'
import {
  choiceDescription,
  flightNames as labels,
  matchingPreviews,
  saveDescription as describe,
} from './saveDescription'
import { adaptAutopilotPath, followAutopilotPath } from './readings'
import { tabCycle } from './tabCycle'

export interface TransferMenu {
  player: FlightPlayer
  refresh(): void
  guard?: RestoreGuard
}

// Owned by the running scene. Closing a transfer dialog or refreshing the
// menu must never give a replaced flight its controls back.
export interface RestoreGuard {
  readonly mode: Mode
  readonly revision: number | undefined
  readonly leaving?: {
    warning(stalled?: boolean): string
    wait(signal: AbortSignal): Promise<void> | undefined
  }
  writing: boolean
  /** A batch transfer or a conflict can change the slot without returning a header. */
  replacement?: SlotHeader | 'check'
}

// The second decision belongs to this confirmation alone. A late receipt
// can change the warning again, including while the pilot reads it.
export async function checkExit(
  leaving: NonNullable<RestoreGuard['leaving']>,
  reviewed: string,
  stalled: boolean,
  signal: AbortSignal,
) {
  if (leaving.warning(stalled) !== reviewed) return { loss: leaving.warning(), stalled: false }
  if (stalled) return
  const deadline = AbortSignal.timeout(5000)
  try {
    await leaving.wait(AbortSignal.any([signal, deadline]))
  } catch {
    if (!deadline.aborted || signal.aborted) return { loss: leaving.warning(), stalled: false }
    return { loss: leaving.warning(true), stalled: true }
  }
  const loss = leaving.warning()
  if (loss !== reviewed) return { loss, stalled: false }
}

type LocalCopy = { type: 'backup' } | { type: 'retry'; digest: string }
type DirectRestore = LocalCopy & { restored(header: SlotHeader, separate: boolean): void }
type CloudChoice = {
  label: string
  latest: boolean
  versions: CloudSave[]
  deviceAlternatives: CloudSave[]
}

function compareSaves(
  mode: Mode,
  source: TransferOffer['source'],
  device?: TransferOffer['source'],
  cloud?: CloudChoice,
) {
  const now = new Date()
  // Carry the other versions shown at selection into the review. The two
  // earlier saves can share a minute even when the device save does not.
  const versions = cloud?.versions ?? []
  const peers = device ? [device, ...versions] : versions
  const incoming = choiceDescription(mode, source, peers, now)
  const local =
    device && choiceDescription(mode, device, cloud?.deviceAlternatives ?? [source], now)
  const matchesHistory =
    cloud &&
    !cloud.latest &&
    versions.some((other) => choiceDescription(mode, other, [source], now) === incoming)
  const note = incoming === local || matchesHistory ? '\n\n' + matchingPreviews : ''
  return { incoming, local, note }
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const item = document.createElement(tag)
  item.textContent = text
  item.className = className
  return item
}

export function attachTransfers(
  root: HTMLElement,
  section: HTMLElement,
  controls: TransferMenu,
  lifetime: AbortSignal,
) {
  const { player } = controls
  const entry = element('div', '', 'player-entry')
  const status = element('span')
  status.setAttribute('role', 'status')
  const button = element('button', player.configured ? 'Account & saves' : 'Import & restore')
  const style = element('style', styles)
  entry.append(style, status, button)
  section.prepend(entry)
  function update() {
    status.textContent = statusText[player.status()]
  }
  player.watch(update, lifetime)
  update()
  return {
    button,
    open(mode: Mode, source = button, copy?: DirectRestore) {
      openPanel(
        root,
        player,
        mode,
        lifetime,
        { button: source, refresh: controls.refresh },
        controls.guard,
        copy,
      )
    },
  }
}

export function openFlightAccount(
  root: HTMLElement,
  player: FlightPlayer,
  initial: Mode,
  dispatch: Dispatch,
  owner: AbortSignal,
  guard?: RestoreGuard,
) {
  openPanel(root, player, initial, owner, { dispatch }, guard)
}

function openPanel(
  root: HTMLElement,
  player: FlightPlayer,
  initial: Mode,
  owner: AbortSignal,
  origin: { button: HTMLButtonElement; refresh(): void } | { dispatch: Dispatch },
  guard?: RestoreGuard,
  copy?: DirectRestore,
) {
  const lifetime = new AbortController()
  const { signal } = lifetime
  const dialog = element('dialog', '', 'flight-menu flight-cloud')
  if ('dispatch' in origin) dialog.append(element('style', menuStyles + styles))
  const title = player.configured ? 'Account & saves' : 'Import & restore'
  dialog.ariaLabel = title
  const header = element('header')
  const top = element('div', '', 'line')
  const close = element('button', 'dispatch' in origin ? 'Return to flight' : 'Back to flights')
  top.append(element('small', player.signedIn ? 'Pilot account' : 'Guest pilot'), close)
  const status = element('p')
  status.setAttribute('role', 'status')
  header.append(top, element('h2', title), status)
  const content = element('div', '', 'transfer-content')
  const message = element('p', '', 'transfer-message')
  message.setAttribute('role', 'status')
  message.tabIndex = -1
  const actions = element('div', '', 'transfer-buttons')
  const profile = element('div', '', 'pilot-profile')
  const identity = element('strong')
  const modeSelect = element('select')
  modeSelect.ariaLabel = 'Save slot'
  for (const mode of saveModes) modeSelect.add(new Option(labels[mode], mode))
  modeSelect.value = initial
  // Point to the mode needing attention once. Never move a selection
  // the pilot has made when a later sync finishes.
  // A shortcut from a specific slot must survive a sync on another flight.
  let firstLook = !copy
  let direct = !!copy
  function updateModes() {
    const hints = {
      conflict: 'Choose',
      available: 'Cloud save',
      inspect: 'Check device',
      missing: 'Missing',
    }
    for (const [index, mode] of saveModes.entries()) {
      const hint = player.attention(mode)
      modeSelect.options[index]!.text = labels[mode] + (hint ? ' · ' + hints[hint] : '')
    }
    const current = player.status()
    if (firstLook && current !== 'checking') {
      firstLook = false
      if (player.attention(initial) !== current)
        modeSelect.value = saveModes.find((mode) => player.attention(mode) === current) ?? initial
    }
  }
  const cards = element('div')
  const body = element('div')
  const review = element('div', '', 'transfer-review')
  followAutopilotPath(() => review.querySelectorAll('p, button'), signal)
  review.hidden = true
  const file = element('input')
  file.type = 'file'
  file.accept = '.json,application/json'
  file.hidden = true
  let changed = false
  let working = false
  let reading = 0
  let drawn = ''

  function end() {
    if (signal.aborted) return
    owner.removeEventListener('abort', end)
    lifetime.abort()
    dialog.close()
    dialog.remove()
    if (!owner.aborted) {
      if ('dispatch' in origin)
        origin.dispatch({ type: 'panel', panel: guard?.replacement ? 'menu' : 'flight' })
      else {
        origin.button.focus()
        if (changed) origin.refresh()
      }
    }
  }
  let showingSync = false
  let announceRetry = false
  function report(value: string, followSync = false) {
    showingSync = followSync
    // The header already announces sync changes. Keep other action
    // results live, even after the message has mirrored the header.
    if (followSync) message.removeAttribute('role')
    else message.setAttribute('role', 'status')
    message.textContent = value
    if (value && !followSync) message.focus()
  }
  function showBody() {
    direct = false
    review.replaceChildren()
    review.hidden = true
    body.hidden = false
    close.focus()
    void showSaves()
  }
  function back() {
    if (guard?.writing) return
    if (!direct && !review.hidden && !working) showBody()
    else end()
  }

  async function replacing<T>(work: () => Promise<T>) {
    if (!guard) return work()
    guard.writing = close.disabled = true
    try {
      return await work()
    } catch (error) {
      if (error instanceof ArchiveConflict) {
        // The restore failed, but the intervening writer may have
        // displaced this ship while the pilot read the confirmation.
        changed = true
        guard.replacement ??= 'check'
      }
      throw error
    } finally {
      // A change confined to other slots leaves this flight playable.
      // On a failed read, Saved flights will check the cursor again.
      if (guard.replacement === 'check' && !signal.aborted) {
        const until = AbortSignal.any([signal, AbortSignal.timeout(5000)])
        const state = await player.state(guard.mode, until).catch(() => undefined)
        if (state && state.revision === guard.revision) delete guard.replacement
      }
      guard.writing = close.disabled = false
      if (guard.replacement && 'dispatch' in origin) close.textContent = 'Review flights'
    }
  }

  async function perform(work: () => Promise<void>, account = false) {
    if (signal.aborted || working) return
    working = true
    for (const control of content.querySelectorAll<HTMLButtonElement | HTMLSelectElement>(
      'button,select',
    ))
      control.disabled = true
    report(account ? 'Updating account…' : 'Checking saves…')
    try {
      await work()
    } catch (error) {
      if (!signal.aborted) {
        showBody()
        if (error instanceof BackupPreservationError) {
          report(
            'The previous local save is too large or in an unsupported format for recovery. Nothing was replaced. Export in Saved flights copies only the current saved flight.',
          )
          return
        }
        report(
          error instanceof SessionChanged
            ? 'Your session changed. Open the account page to sign in again.'
            : account
              ? 'Could not update your account. Check your connection and try again.'
              : error instanceof ArchiveConflict
                ? 'A save changed. Review the latest copies before choosing again.'
                : 'Could not verify this flight. Check the file, connection and storage, then try again.',
        )
      }
    } finally {
      working = false
      for (const control of content.querySelectorAll<HTMLButtonElement | HTMLSelectElement>(
        'button,select',
      ))
        control.disabled = false
    }
  }

  function action(
    parent: HTMLElement,
    label: string,
    handle: () => void | Promise<void>,
    primary = false,
  ) {
    const button = element('button', label, primary ? 'primary' : '')
    button.onclick = () => {
      if (!working && dialog.open && dialog.contains(button) && !button.closest('[hidden]'))
        void handle()
    }
    parent.append(button)
    return button
  }

  function confirm(
    heading: string,
    detail: string,
    label: string,
    apply: () => Promise<void>,
    exit?: 'account' | 'replace',
    stalled = false,
  ) {
    if (signal.aborted) return
    report('')
    body.hidden = true
    review.hidden = false
    const choices = element('div', '', 'transfer-buttons')
    const leaving = exit && !guard?.replacement ? guard?.leaving : undefined
    const risk = leaving?.warning(stalled) ?? ''
    const description = adaptAutopilotPath(risk ? risk + '\n\n' + detail : detail)
    review.replaceChildren(element('strong', heading), element('p', description), choices)
    const cancel = action(choices, 'Cancel', direct ? end : showBody)
    cancel.ariaDescription = heading + ' ' + description
    async function accept() {
      if (leaving) {
        if (proceed.disabled) return
        proceed.disabled = true
        cancel.focus()
        const changed = await checkExit(leaving, risk, stalled, signal)
        if (signal.aborted || !review.contains(proceed)) return
        if (changed) return confirm(heading, detail, label, apply, exit, changed.stalled)
      }
      return perform(apply, exit === 'account')
    }
    const proceed = action(choices, label, accept, true)
    proceed.ariaDescription = description
    dialog.scrollTop = 0
    cancel.focus()
  }

  async function propose(offer: TransferOffer, kind: LocalCopy['type'] | 'file' | CloudChoice) {
    const { mode, source, revision } = offer
    const previous = revision ? await player.deviceSlot(mode, signal) : undefined
    signal.throwIfAborted()
    if (previous && previous.revision !== revision) throw new ArchiveConflict()
    const local = kind === 'backup' || kind === 'retry'
    const heading = local ? 'Restore ' : revision ? 'Replace ' : 'Import '
    const cloud = typeof kind === 'object' ? kind : undefined
    const label =
      cloud?.label ??
      (kind === 'backup' ? 'Previous local save' : kind === 'retry' ? 'Saved retry' : 'Incoming')
    const { incoming, local: current, note } = compareSaves(mode, source, previous, cloud)
    confirm(
      heading + labels[mode] + '?',
      label +
        ' · ' +
        incoming +
        (current ? '\n\nReplacing · ' + (cloud ? 'Device · ' : '') + current : '') +
        note +
        '\n\n' +
        (previous
          ? kind === 'backup'
            ? 'The save you replace becomes the backup if it can be verified. '
            : 'You can restore one previous flight per slot on this device. Replacing a save can overwrite an older local backup. '
          : '') +
        (player.signedIn && !cloud?.latest ? 'This flight will also sync to your account. ' : '') +
        (mode === guard?.mode
          ? 'This ends your active flight. Load the restored flight or choose another save.'
          : 'Your active flight will continue until you load the save.'),
      revision ? 'Replace local save' : local ? 'Restore save' : 'Import save',
      async () => {
        // Don't let Escape retire the owner between the transaction
        // committing and the archive handing back its verified selection.
        const saved =
          guard?.mode === mode
            ? await replacing(async () => {
                const header = await offer.apply(
                  AbortSignal.any([signal, AbortSignal.timeout(transferTimeoutMs)]),
                )
                if (header.revision !== revision) {
                  // The pilot replaced this slot before the new flight made
                  // its first save. Reload must not repeat that old request.
                  clearPendingStart()
                  guard.replacement = header
                } else if (guard.revision !== revision) {
                  // A duplicate file may match a newer save in another tab.
                  guard.replacement ??= 'check'
                  changed = true
                }
                return header
              })
            : await offer.apply(signal)
        if (saved.revision === revision) {
          if (signal.aborted) return
          modeSelect.value = mode
          showBody()
          report(labels[mode] + ' is already saved on this device. Your saves are unchanged.')
          return
        }
        changed = true
        if (signal.aborted) {
          if (!owner.aborted && 'refresh' in origin) origin.refresh()
          return
        }
        if (direct && copy) {
          copy.restored(saved, player.keptSeparate(saved))
          end()
          return
        }
        modeSelect.value = mode
        showBody()
        report(
          labels[mode] +
            ('dispatch' in origin
              ? ' saved. Choose Saved flights, then Load to play it.'
              : ' saved. Go back to Saved flights and choose Load to play it.') +
            (player.keptSeparate(saved)
              ? ' Your backup is unchanged. Your previous flight is in Preserved copies.'
              : ''),
        )
      },
      mode === guard?.mode ? 'replace' : undefined,
    )
  }

  function restore(mode: Mode, selected: LocalCopy) {
    return perform(async () => {
      const offer =
        selected.type === 'backup'
          ? await player.fromBackup(mode, signal)
          : await player.fromRetry(mode, selected.digest, signal)
      if (!offer || offer.mode !== mode) throw new ArchiveConflict()
      await propose(offer, selected.type)
    })
  }

  function card(heading: string, detail: string) {
    const block = element('div', '', 'transfer-card')
    block.append(element('strong', heading), element('p', detail))
    const controls = element('div', '', 'transfer-buttons')
    block.append(controls)
    return { block, controls }
  }

  async function showSaves() {
    const mode = modeSelect.value
    if (!isMode(mode) || signal.aborted || body.hidden) return
    const serial = ++reading
    const valid = () => !signal.aborted && serial === reading && !body.hidden
    try {
      const [state, backup, slot, retry] = await Promise.all([
        player.state(mode, signal),
        player.hasBackup(mode, signal),
        player.deviceSlot(mode, signal).catch(() => null),
        player.savedRetry(mode, signal).catch(() => null),
      ])
      if (!valid()) return
      const list = player.history(mode)
      // Keep focus and the open history while a sync finds nothing new.
      const head = list[0]
      const empty = !head && [player.status(), player.attention(mode)]
      // "Saved today" changes at midnight.
      const day = new Date().toDateString()
      const next = JSON.stringify([mode, state, backup, slot, retry, list, empty, day])
      if (next === drawn) return
      const earlier = list.slice(1)
      const diverged = head && head.id !== state.base
      // A synced cloud head and its device slot are the same choice.
      const canRestoreHead = head && (diverged || state.pending)
      const deviceAlternatives = canRestoreHead ? list : earlier
      const local = slot?.revision
        ? choiceDescription(mode, slot, [...deviceAlternatives, ...(retry ? [retry] : [])])
        : state.revision || !slot
          ? 'Check Saved flights for this device'
          : 'No local save'
      const result = document.createDocumentFragment()
      if (player.signedIn) {
        const choice = diverged && state.pending
        // The queue and the inspected slot can come from different revisions.
        // Only compare seeds from the checked archive headers.
        const device = slot?.revision && slot.revision === state.revision ? slot : undefined
        const latest = { label: 'Cloud', versions: earlier, latest: true, deviceAlternatives }
        const comparison =
          head && compareSaves(mode, head, canRestoreHead ? device : undefined, latest)
        const details = comparison
          ? comparison.incoming
          : player.attention(mode) === 'missing'
            ? state.pending
              ? 'The previous cloud copy is missing. Your device save is still queued.'
              : 'The previous cloud copy is missing. Your local flight stays on this device.'
            : ['synced', 'available', 'conflict', 'inspect', 'missing'].includes(player.status())
              ? 'No cloud save yet.'
              : player.status() === 'signIn'
                ? 'Sign in again to check your cloud saves.'
                : 'Waiting for the cloud. Sync resumes automatically when connected.'
        const current = card(
          choice
            ? 'Which flight should you keep?'
            : diverged
              ? 'Available from cloud'
              : 'Latest cloud save',
          choice
            ? 'Cloud · ' +
                details +
                '\n\nDevice · ' +
                (comparison?.local ?? describe(choice)) +
                (comparison?.note ?? '')
            : details + (comparison?.note ?? ''),
        )
        if (!head && state.pending && player.attention(mode) === 'missing')
          action(current.controls, 'Create cloud copy', () =>
            confirm(
              'Create a new cloud copy?',
              labels[mode] + ' · ' + describe(state.pending!),
              'Create cloud copy',
              async () => {
                await player.keepDevice(mode, state, null, signal)
                showBody()
                report(statusText[player.status()], true)
              },
            ),
          )
        if (canRestoreHead) {
          action(
            current.controls,
            choice ? 'Use cloud save' : 'Restore from cloud',
            () =>
              perform(async () => {
                // A sync can add a newer head before these cards are redrawn.
                if (player.history(mode)[0]?.id !== head.id) throw new ArchiveConflict()
                await propose(player.fromCloud(mode, state, head), latest)
              }),
            !choice,
          )
          if (choice)
            action(current.controls, 'Keep device save', () =>
              confirm(
                'Keep device save?',
                'Upload the ' +
                  labels[mode] +
                  ' save on this device instead of the cloud save?\n\nDevice · ' +
                  (comparison?.local ?? local) +
                  '\n\nCloud · ' +
                  details +
                  (comparison?.note ?? '') +
                  '\n\nThe cloud keeps the last three versions.',
                'Keep device save',
                async () => {
                  await player.keepDevice(mode, state, head, signal)
                  showBody()
                  report(statusText[player.status()], true)
                },
              ),
            )
        }
        result.append(current.block)
        if (list.length > 1) {
          const previous = element('details')
          previous.open = !!cards.querySelector('details[open]')
          const summary = element('summary', 'Earlier cloud saves (' + earlier.length + ')')
          previous.append(summary)
          let matching = false
          for (const [index, save] of earlier.entries()) {
            const versions = list.filter((other) => other !== save)
            const label =
              'Earlier cloud save' +
              (earlier.length > 1 ? ` ${index + 1} of ${earlier.length}` : '')
            const version = { label, versions, latest: false, deviceAlternatives }
            const { incoming, note } = compareSaves(mode, save, device, version)
            if (note) matching = true
            const row = card(label, incoming)
            action(row.controls, 'Restore this version', () =>
              perform(async () => propose(player.fromCloud(mode, state, save), version)),
            ).ariaDescription = label + ' · ' + incoming
            previous.append(row.block)
          }
          if (matching) summary.after(element('p', matchingPreviews))
          result.append(previous)
        }
      }
      const device = card('On this device', local + (state.pending ? ' · Upload pending' : ''))
      if (backup)
        action(device.controls, 'Restore previous local save', () =>
          restore(mode, { type: 'backup' }),
        )
      result.append(device.block)
      if (retry) {
        const detail = choiceDescription(mode, retry, slot?.revision ? [slot] : [])
        const attempt = card(
          'Latest retry with progress',
          detail + (detail === local ? '\n\n' + matchingPreviews : ''),
        )
        action(attempt.controls, 'Restore saved retry', () =>
          restore(mode, { type: 'retry', digest: retry.digest }),
        )
        result.append(attempt.block)
      }
      const focused = cards.contains(document.activeElement)
      cards.replaceChildren(result)
      drawn = next
      if (focused) modeSelect.focus()
    } catch {
      if (!valid()) return
      drawn = ''
      cards.replaceChildren(
        element('p', 'Device storage unavailable. Check site permissions and retry.'),
      )
    }
  }

  function link(name: string, path: string) {
    const anchor = element('a', name)
    anchor.href = path
    anchor.target = '_blank'
    anchor.rel = 'noopener noreferrer'
    return anchor
  }
  if (player.signedIn) {
    const controls = element('div', '', 'transfer-buttons')
    const manage = link('Manage account', '/account?manage')
    manage.title = 'Profile, security and account deletion (opens a new tab)'
    controls.append(manage)
    for (const label of ['Switch to guest', 'Sign out']) {
      const signingOut = label === 'Sign out'
      action(controls, label, () =>
        confirm(
          label + '?',
          'This ends your flight. Local saves stay on this device.' +
            (signingOut ? '' : ' Your account will stay signed in.'),
          label,
          () => player.leaveAccount(signingOut, signal),
          'account',
        ),
      )
    }
    profile.append(
      identity,
      controls,
      element(
        'p',
        'Manage account opens a new tab. Choose Security there to change sign-in settings or delete the account.',
      ),
    )
  } else if (player.configured)
    action(
      actions,
      'Sign in or create account',
      () => {
        confirm(
          'Open pilot account?',
          'Opening your account ends this flight. Your guest flights stay in this browser.',
          'Continue',
          async () => {
            player.openAccount()
          },
          'account',
        )
      },
      true,
    )
  if ('dispatch' in origin)
    action(actions, 'Saved flights', () => origin.dispatch({ type: 'panel', panel: 'menu' }))
  let retry: HTMLButtonElement | undefined
  if (player.signedIn) {
    const transfer = action(actions, 'Transfer browser flights', async () => {
      await perform(async () => {
        const config = configuration()
        const pilot = config && selectedPlayer(config)
        if (!config || !pilot || !player.current()) throw new SessionChanged()
        const { showTransfer } = await import('../cloud/transferDialog')
        const clerk = await connectClerk(config)
        const session = clerk.session
        if (!session || !player.current() || clerk.user?.id !== pilot) throw new SessionChanged()
        let transferred = false
        await replacing(async () => {
          await showTransfer(
            {
              config,
              clerk,
              session,
              owner: pilot,
              previous: pilot,
              activeMode: guard?.replacement ? undefined : guard?.mode,
            },
            signal,
            () => {
              transferred = changed = true
              if (guard) guard.replacement ??= 'check'
              if (signal.aborted && !owner.aborted && 'refresh' in origin) origin.refresh()
            },
          )
        })
        if (transferred && guard?.replacement) clearPendingStart()
        if (signal.aborted) return
        report(
          transferred && guard?.replacement
            ? 'Check Saved flights and load a flight to continue.'
            : transferred
              ? 'dispatch' in origin
                ? 'Your current flight is still open. Choose Saved flights, then Load to play a transferred flight.'
                : 'Your current flight is still open. Go back to Saved flights and choose Load to play a transferred flight.'
              : '',
        )
        void player.refresh()
        void showSaves()
      })
      if (!signal.aborted) transfer.focus()
    })
    transfer.className = 'transfer-browser'
    retry = action(actions, 'Retry sync', () =>
      perform(async () => {
        // A failed list request can return straight to the same offline
        // status. Announce the first reply even if its text is unchanged.
        announceRetry = true
        await player.refresh()
        report(statusText[player.status()], true)
      }),
    )
  }
  action(actions, 'Import file', () => file.click())
  file.onchange = () => {
    const picked = file.files?.[0]
    file.value = ''
    if (picked) void perform(async () => propose(await player.fromFile(picked, signal), 'file'))
  }
  const help = element(
    'p',
    player.signedIn
      ? 'Flights save and sync automatically across devices. Transfer copies guest flights and backups to this account. The originals stay in this browser.'
      : 'Guest flights save automatically in this browser. Import a flight file (.json) from another browser or address.',
  )
  const info = element('footer')
  for (const [name, path] of [
    ['About the game', '/about.html'],
    ['Privacy policy', '/privacy.html'],
  ] as const)
    info.append(link(name, path))
  if (player.signedIn) body.append(profile)
  body.append(actions, file, help, modeSelect, cards, info)
  content.append(message, body, review)
  dialog.append(header, content)
  root.append(dialog)
  close.onclick = back
  dialog.oncancel = (event) => {
    event.preventDefault()
    back()
  }
  dialog.onkeydown = (event) => {
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      if (!event.repeat) back()
    }
    if (event.key === 'Tab')
      tabCycle(event, dialog, 'button:enabled,select:enabled,summary,a[href]')
  }
  owner.addEventListener('abort', end, { once: true })
  modeSelect.onchange = () => {
    firstLook = false
    report('')
    drawn = ''
    cards.replaceChildren()
    void showSaves()
  }
  function update() {
    const text = statusText[player.status()]
    if (announceRetry || status.textContent !== text) status.textContent = text
    announceRetry = false
    if (showingSync && message.textContent !== text) message.textContent = text
    if (retry) retry.hidden = player.status() !== 'offline'
    identity.textContent =
      player.email() ?? (player.status() === 'signIn' ? 'Sign in again to sync' : 'Pilot account')
    updateModes()
  }
  player.watch(() => {
    update()
    if (player.status() !== 'checking') void showSaves()
  }, signal)
  update()
  body.hidden = direct
  dialog.showModal()
  close.focus()
  if (copy) void restore(initial, copy)
  else {
    void showSaves()
    if (player.signedIn) void player.refresh()
  }
}
