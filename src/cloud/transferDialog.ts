import type { Mode } from '../core/contracts'
import { flightNames, saveDescription } from '../ui/saveDescription'
import { tabCycle } from '../ui/tabCycle'
import type { Replacement, TransferReport } from './browserFlights'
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
}

function summary(report: TransferReport, problem: string) {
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
  if (report.preserved.length)
    lines.push(
      'Backups kept for ' +
        modes(report.preserved) +
        '. Find previous device flights under Saved flights → Preserved copies.',
    )
  if (blocked.length)
    lines.push(
      'Check ' +
        modes(blocked) +
        '. Reopen the game to resume interrupted flights. Check Account & saves for pending uploads or conflicts before retrying.',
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

// Use the displayed Clerk session, even when a different pilot last flew
// here. Transferring never selects an archive, launches a flight or signs out.
export async function showTransfer(
  { config, clerk, session, owner, previous }: Pilot,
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
  dialog.className = 'browser-transfer'
  dialog.ariaLabel = 'Transfer browser flights'
  dialog.innerHTML = `<style>${styles}</style>
    <h2>Transfer browser flights</h2>
    <p role="status">Checking guest flights in this browser…</p>
    <div></div>
    <p class="originals">Originals stay in this browser. Guest files in Preserved copies don’t transfer.
      To export one, sign out and open Saved flights → Preserved copies.</p>
    <footer><button>Cancel</button><button hidden>Replace account flights</button></footer>`
  const title = dialog.querySelector('h2')!
  const status = dialog.querySelector('p')!
  const details = dialog.querySelector('div')!
  const cancel = dialog.querySelector('button')!
  const replace = dialog.querySelector<HTMLButtonElement>('button[hidden]')!
  const report: TransferReport = {
    uploaded: 0,
    existing: 0,
    unverified: 0,
    outsideHistory: 0,
    blocked: [],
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
    if (event.key === 'Tab') tabCycle(event, dialog, 'button')
  }
  function review(items: Replacement[]) {
    checkSession()
    title.textContent = 'Replace account flights?'
    status.textContent = 'The cloud keeps three versions per slot. Older versions may be lost.'
    for (const item of items) {
      const heading = document.createElement('strong')
      heading.textContent =
        flightNames[item.mode] +
        (item.earlierOnly
          ? item.device
            ? ' · Restore the current cloud flight on this device'
            : ' · Add to earlier versions only'
          : ' · Make guest flight current')
      details.append(heading)
      if (item.cloud && item.uploads.length === 3) {
        const warning = document.createElement('p')
        warning.textContent =
          'Three incoming flights will replace the entire cloud history for this slot.'
        details.append(warning)
      }
      for (const [label, flight] of [
        ['Incoming', item.earlierOnly && !item.device ? item.uploads[0]?.flight : item.incoming],
        ['Device', item.device],
        ['Cloud', item.cloud],
      ] as const) {
        if (!flight) continue
        const line = document.createElement('p')
        line.textContent = label + ' · ' + saveDescription(flight)
        details.append(line)
      }
    }
    replace.hidden = false
    cancel.focus({ preventScroll: true })
    dialog.scrollTop = 0
    return new Promise<void>((resolve, reject) => {
      const stop = () => reject(signal.reason)
      signal.addEventListener('abort', stop, { once: true })
      replace.onclick = () => {
        signal.removeEventListener('abort', stop)
        replace.hidden = true
        details.replaceChildren()
        cancel.focus()
        resolve()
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
    status.textContent = summary(report, problem)
    details.replaceChildren()
    replace.hidden = true
    cancel.textContent = 'Done'
    cancel.focus()
    await closed
  } finally {
    close()
    dialog.remove()
    unsubscribe?.()
  }
}
