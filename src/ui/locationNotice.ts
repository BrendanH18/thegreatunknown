import type { Mode, SlotHeader } from '../core/contracts'
import { launchQuery } from '../core/flightStart'
import { untaggedSpot } from '../core/spot'
import type { SaveDetails } from '../game/saveDetails'
import { focusFlight } from './menus'
import { flightNames, saveDescription } from './saveDescription'
import './locationNotice.css'

// The pilot can still use every control in the preview. Never silently
// follow a modified URL or copy query values into the explanation.
export function locationNotice(mission: HTMLElement, mode: Mode) {
  const clean = untaggedSpot(location.pathname, location.search)
  const name = mode === 'sol' ? 'Earth' : mode === 'sandbox' ? 'Sandbox' : 'The Great Unknown'
  const notice = document.createElement('aside')
  notice.className = 'locationNotice'
  notice.ariaLabel = 'Shared location'
  const message = document.createElement('div')
  message.setAttribute('role', 'status')
  const title = document.createElement('strong')
  title.textContent = clean ? 'Extra tags on this link' : 'Location unavailable'
  message.append(title, 'Previewing ' + name + '. Your saves are unchanged.')
  notice.append(message)
  if (clean) {
    const retry = document.createElement('a')
    retry.textContent = 'Open clean link'
    retry.href = clean
    notice.append(retry)
  }
  const close = document.createElement('button')
  close.textContent = 'Dismiss'
  close.onclick = () => {
    notice.remove()
    focusFlight()
  }
  notice.append(close)
  mission.before(notice)
  return notice
}

// A preview with an occupied slot is inert until the pilot has seen the
// cost of flying here. Following either link leaves both local copies alone.
export function reviewSharedFlight(
  root: HTMLElement,
  header: SlotHeader,
  details: SaveDetails,
  rejected: boolean,
  signal: AbortSignal,
  fly: () => void,
) {
  const { mode, seed } = header
  const clean = rejected && untaggedSpot(location.pathname, location.search)
  const dialog = document.createElement('dialog')
  dialog.className = 'sharedPreview'
  dialog.setAttribute('aria-labelledby', 'shared-title')
  dialog.setAttribute('aria-describedby', 'shared-save shared-change')
  const title = document.createElement('h2')
  title.id = 'shared-title'
  title.textContent = clean
    ? 'Extra tags on this link'
    : rejected
      ? 'Location unavailable'
      : 'Fly here?'
  const saved = document.createElement('p')
  saved.id = 'shared-save'
  const name = document.createElement('strong')
  name.textContent = flightNames[mode]
  saved.append(name, saveDescription(details))
  const action = document.createElement('p')
  action.id = 'shared-change'
  const fallback =
    mode === 'sol' ? 'Earth orbit' : mode === 'sandbox' ? 'Sandbox' : 'a distant orbit'
  action.textContent =
    (rejected
      ? 'The shared location did not open. You’re previewing ' + fallback + '. '
      : 'This is a fresh preview. ') +
    'Your first change, even selecting a target, backs up this save and may replace an older backup.'
  const review = document.createElement('a')
  review.textContent = 'Review saved flight'
  review.href = '/play?' + launchQuery({ mode, seed: seed ?? 1 })
  const accept = document.createElement('button')
  accept.textContent = rejected ? 'Start ' + fallback : 'Fly here'
  dialog.append(title, saved, action)
  if (clean) {
    const link = document.createElement('a')
    link.href = clean
    link.textContent = 'Open clean link'
    dialog.append(link)
  }
  dialog.append(review, accept)
  function dispose() {
    signal.removeEventListener('abort', dispose)
    dialog.close()
    dialog.remove()
  }
  signal.addEventListener('abort', dispose, { once: true })
  dialog.oncancel = (event) => {
    event.preventDefault()
    review.click()
  }
  accept.onclick = () => {
    dispose()
    fly()
  }
  root.append(dialog)
  dialog.showModal()
}
