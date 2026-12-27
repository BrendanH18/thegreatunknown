import type { Mode } from '../core/contracts'
import { untaggedSpot } from '../core/spot'
import { focusFlight } from './menus'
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
