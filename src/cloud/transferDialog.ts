import type { Mode } from '../core/contracts'
import { choiceDescription, flightNames, matchingPreviews } from '../ui/saveDescription'
import { tabCycle } from '../ui/tabCycle'
import type { TransferReport, TransferSlot } from './browserFlights'
import {
  type AccountConfig,
  type Clerk,
  playerSession,
  selectedPlayer,
  SessionChanged,
} from './clerk'
import { RateLimit, remoteSaves } from './remote'
import styles from './transferDialog.css?inline'

interface Pilot {
  config: AccountConfig
  clerk: Clerk
  session: NonNullable<Clerk['session']>
  owner: string
  previous: string | undefined
  activeMode?: Mode | undefined
}

function summary(report: TransferReport, problem: string, guestAction: string) {
  const { uploaded, existing, unverified, blocked, failed } = report
  const lines: string[] = []
  if (uploaded) lines.push(uploaded === 1 ? '1 flight uploaded.' : uploaded + ' flights uploaded.')
  if (existing)
    lines.push(
      existing === 1 ? '1 flight already transferred.' : existing + ' flights already transferred.',
    )
  if (report.outsideHistory)
    lines.push('Older flights beyond the three cloud versions for a slot stay in this browser.')
  if (unverified)
    lines.push(
      unverified === 1
        ? 'Could not verify 1 browser flight.'
        : 'Could not verify ' + unverified + ' browser flights.',
    )
  const modes = (list: Mode[]) => list.map((mode) => flightNames[mode]).join(', ')
  if (report.skipped.length)
    lines.push('Skipped ' + modes(report.skipped) + '. Transfer again to include skipped slots.')
  if (report.preserved.length)
    lines.push(
      'Backups kept for ' +
        modes(report.preserved) +
        '. Find previous device flights under Saved flights → Preserved copies.',
    )
  if (blocked.guestRecovery.length)
    lines.push(
      'Check ' +
        modes(blocked.guestRecovery) +
        '. Choose ' +
        guestAction +
        ' to review the interrupted guest flight. Then return to your account to retry the transfer.',
    )
  if (blocked.guestChanged.length)
    lines.push(
      'Check ' +
        modes(blocked.guestChanged) +
        '. The guest save changed. Retry to review it again.',
    )
  if (blocked.accountRecovery.length)
    lines.push(
      'Check ' +
        modes(blocked.accountRecovery) +
        '. Reopen the game as this pilot on this device to resume the interrupted account flight before retrying.',
    )
  if (blocked.device.length)
    lines.push(
      'Check ' +
        modes(blocked.device) +
        ' in Flights → New & saved flights as this pilot on this device.',
    )
  if (blocked.account.length)
    lines.push(
      'Check ' +
        modes(blocked.account) +
        ' in Account & saves for pending uploads or conflicts before retrying.',
    )
  if (failed.length)
    lines.push(
      'Could not finish ' +
        modes(failed) +
        '. Check your connection and browser storage, then retry.',
    )
  if (problem) lines.push(problem)
  if (report.history)
    lines.push(
      'To find earlier flights, choose a save slot in Account & saves and open Earlier cloud saves.',
    )
  if (!lines.length) return 'No guest flights found in this browser.'
  return lines.join(' ')
}

function checkbox(parent: HTMLElement, name: string) {
  const label = document.createElement('label')
  const input = document.createElement('input')
  input.type = 'checkbox'
  label.append(input, name)
  parent.append(label)
  return input
}

function replacesSave(item: TransferSlot) {
  return !!(item.device || item.cloud)
}

function describeSlot(details: HTMLElement, item: TransferSlot, choose: boolean) {
  const name = flightNames[item.mode]
  const heading = document.createElement('strong')
  details.append(heading)
  const input = choose ? checkbox(heading, name) : undefined
  const description = document.createElement('div')
  description.id = 'transfer-' + item.mode
  details.append(description)
  if (input) input.setAttribute('aria-describedby', description.id)
  else heading.textContent = name

  const action = document.createElement('span')
  if (replacesSave(item)) action.className = 'replacement'
  action.textContent = !item.adopt
    ? 'Adds to earlier versions only'
    : item.earlierOnly
      ? 'Restores the current cloud flight on this device'
      : replacesSave(item)
        ? 'Replaces your account flight'
        : 'Copies the guest flight to your account'
  description.append(action)
  const now = new Date()
  // Inserts advance through the list, pushing out only the old tail.
  const removed = item.history.slice(3 - item.uploads.length)
  if (removed.length) {
    const warning = document.createElement('p')
    warning.className = 'replacement'
    warning.textContent =
      (item.uploads.length === 3
        ? 'Three incoming flights will replace the entire cloud history. '
        : '') +
      (removed.length === 1
        ? 'This will remove 1 cloud version, the oldest.'
        : 'This will remove ' + removed.length + ' cloud versions.')
    description.append(warning)
    for (const save of removed) {
      const index = item.history.indexOf(save)
      const label =
        index === 0
          ? 'Latest cloud save'
          : 'Earlier cloud save' + (item.history.length === 3 ? ' ' + index + ' of 2' : '')
      const line = document.createElement('p')
      line.textContent =
        label +
        ' · ' +
        choiceDescription(
          item.mode,
          save,
          item.history.filter((other) => other !== save),
          now,
        )
      description.append(line)
    }
  }
  const copies = [
    ['Incoming', item.adopt ? item.incoming : item.uploads[0]?.flight],
    ['Device', item.device],
    ['Cloud', item.cloud],
  ] as const
  const flights = copies.flatMap(([, flight]) => (flight ? [flight] : []))
  const previews = new Map<string, string>()
  let matching = false
  for (const [label, flight] of copies) {
    if (!flight) continue
    const others = flights.filter((other) => other !== flight)
    const preview = choiceDescription(item.mode, flight, others, now)
    const previous = previews.get(preview)
    if (previous && !(item.syncedPair && previous === 'Device' && label === 'Cloud'))
      matching = true
    previews.set(preview, label)
    const line = document.createElement('p')
    line.textContent = label + ' · ' + preview
    description.append(line)
  }
  if (matching) {
    const note = document.createElement('p')
    note.textContent = matchingPreviews
    description.append(note)
  }
  return input
}

// Use the displayed Clerk session, even when a different pilot last flew
// here. Transferring never selects an archive, launches a flight or signs out.
export async function showTransfer(
  { config, clerk, session, owner, previous, activeMode }: Pilot,
  until?: AbortSignal,
  changed = () => {},
) {
  until?.throwIfAborted()
  const lifetime = new AbortController()
  const request = new AbortController()
  const { signal } = request
  const current = () =>
    clerk.user?.id === owner &&
    !!clerk.session &&
    clerk.session.id === session.id &&
    selectedPlayer(config) === previous
  function checkSession() {
    signal.throwIfAborted()
    if (!current()) throw new SessionChanged()
  }
  const remote = remoteSaves({
    ...playerSession(config, owner),
    current,
    async token() {
      checkSession()
      const token = await session.getToken()
      checkSession()
      if (!token) throw new SessionChanged()
      return token
    },
  })

  const dialog = document.createElement('dialog')
  const guestAction = document.querySelector('main.boarding') ? 'Play as guest' : 'Switch to guest'
  dialog.className = 'browser-transfer'
  dialog.ariaLabel = 'Transfer browser flights'
  dialog.innerHTML = `<style>${styles}</style>
    <section tabindex="0">
      <h2>Transfer browser flights</h2>
      <p role="status">Checking guest flights in this browser…</p>
      <div></div>
      <p class="originals">Originals stay in this browser. Guest files in Preserved copies don’t transfer.
        To export one as a guest, open Flights → New & saved flights → Preserved copies.</p>
    </section>
    <footer>
      <span id="transfer-impact" class="replacement" aria-live="polite"></span>
      <button autofocus>Cancel</button><button hidden></button>
    </footer>`
  const impact = dialog.querySelector('#transfer-impact')!
  const title = dialog.querySelector('h2')!
  const status = dialog.querySelector('p')!
  const details = dialog.querySelector('div')!
  const cancel = dialog.querySelector('button')!
  const confirm = dialog.querySelector<HTMLButtonElement>('button[hidden]')!
  const report: TransferReport = {
    uploaded: 0,
    existing: 0,
    unverified: 0,
    outsideHistory: 0,
    skipped: [],
    blocked: { guestRecovery: [], guestChanged: [], accountRecovery: [], device: [], account: [] },
    failed: [],
    preserved: [],
    history: false,
  }
  let copying = false
  let finished = false
  function close() {
    lifetime.abort()
    request.abort()
    dialog.close()
  }
  function stop() {
    if (!copying || finished) close()
    else request.abort()
  }
  cancel.onclick = stop
  dialog.oncancel = (event) => {
    event.preventDefault()
    stop()
  }
  dialog.onkeydown = (event) => {
    event.stopPropagation()
    if (event.key === 'Tab') tabCycle(event, dialog, 'section, input, button:enabled')
  }
  async function review(items: TransferSlot[]) {
    checkSession()
    const active = items.find((item) => item.adopt && item.mode === activeMode)
    const replacing = items.some(replacesSave)
    if (!active && !replacing) return new Set(items.map((item) => item.mode))

    const choose = items.length > 1
    const instructions: string[] = []
    if (choose) {
      title.textContent = 'Choose slots to transfer'
      instructions.push('Only checked slots transfer.')
      if (active) instructions.push('Skip ' + flightNames[active.mode] + ' to keep flying.')
    } else if (!replacing) {
      title.textContent = 'Transfer this browser flight?'
    } else if (items[0]!.adopt) {
      title.textContent = 'Replace account flights?'
      confirm.textContent = 'Replace account flights'
    } else {
      title.textContent = 'Replace earlier cloud saves?'
      confirm.textContent = 'Replace earlier versions'
    }
    if (replacing)
      instructions.push('The cloud keeps three versions per slot. Older versions may be lost.')
    status.textContent = instructions.join(' ')
    const all = choose ? checkbox(details, 'Select all slots') : undefined
    const inputs = items.map((item) => {
      const input = describeSlot(details, item, choose)
      if (input) input.checked = item !== active && !replacesSave(item)
      return input
    })
    const selected = () => items.filter((_, index) => !choose || inputs[index]?.checked)
    function update() {
      const slots = selected()
      const ending = active && slots.includes(active)
      impact.textContent = ending
        ? 'Transferring ' +
          flightNames[active.mode] +
          ' ends your active flight. You’ll lose unsaved progress. Load a save to continue.'
        : ''
      if (ending) confirm.setAttribute('aria-describedby', impact.id)
      else confirm.removeAttribute('aria-describedby')
      if (all) {
        all.checked = slots.length === items.length
        all.indeterminate = !all.checked && slots.length > 0
        confirm.disabled = !slots.length
      }
      if (choose || !replacing)
        confirm.textContent = slots.some(replacesSave)
          ? 'Transfer and replace'
          : ending
            ? 'Transfer and end flight'
            : 'Transfer selected'
    }
    if (all) {
      all.onchange = () => {
        for (const input of inputs) if (input) input.checked = all.checked
      }
      details.onchange = update
    }
    update()
    confirm.hidden = false
    cancel.focus({ preventScroll: true })
    dialog.querySelector('section')!.scrollTop = 0
    return new Promise<Set<Mode>>((resolve, reject) => {
      const stop = () => reject(signal.reason)
      signal.addEventListener('abort', stop, { once: true })
      confirm.onclick = () => {
        const modes = new Set(selected().map((item) => item.mode))
        signal.removeEventListener('abort', stop)
        confirm.hidden = true
        impact.textContent = ''
        details.replaceChildren()
        cancel.focus()
        resolve(modes)
      }
    })
  }
  function progress(mode: Mode) {
    copying = true
    title.textContent = 'Transfer browser flights'
    status.textContent = 'Transferring ' + flightNames[mode] + '…'
  }
  const options = { signal: lifetime.signal }
  const sessionChanged = () => {
    if (!current()) request.abort(new SessionChanged())
  }
  const closed = new Promise<void>((resolve) => {
    lifetime.signal.addEventListener('abort', () => resolve(), { once: true })
  })
  window.addEventListener('storage', sessionChanged, options)
  window.addEventListener('pagehide', close, options)
  until?.addEventListener('abort', close, options)
  let unsubscribe: (() => void) | undefined
  try {
    document.body.append(dialog)
    dialog.showModal()
    let problem = ''
    try {
      unsubscribe = clerk.addListener?.(({ user }) => {
        if (user?.id !== owner || !current()) request.abort(new SessionChanged())
      })
      const { transferFlights } = await import('./browserFlights')
      await transferFlights(config.origin + '/' + owner, remote, signal, report, {
        checkSession,
        review,
        progress,
        changed,
      })
    } catch (error) {
      problem =
        error instanceof SessionChanged || signal.reason instanceof SessionChanged
          ? 'Your sign-in changed. Reopen your account before trying again.'
          : signal.aborted
            ? 'Transfer stopped. Retry to check any uploads still in progress.'
            : error instanceof RateLimit
              ? 'The cloud is busy. Try again in a minute.'
              : 'Could not check your flights. Check your connection and browser storage, then retry.'
    }
    if (lifetime.signal.aborted) return
    finished = true
    title.textContent = 'Browser flights'
    status.textContent = summary(report, problem, guestAction)
    impact.textContent = ''
    details.replaceChildren()
    confirm.hidden = true
    cancel.textContent = 'Done'
    cancel.focus()
    await closed
  } finally {
    close()
    dialog.remove()
    unsubscribe?.()
  }
}
