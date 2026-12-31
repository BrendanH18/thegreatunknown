import type { Action, MenuSample, Mode, PreservedPage } from '../core/contracts'
import { saveDescription } from './saveDescription'

// A page belongs to one request. Never sort or filter a bad reply into a
// different page, or continue from a cursor the pilot hasn't seen.
export function checkedPage(page: PreservedPage | undefined, mode: Mode, after: string | null) {
  if (!page || page.mode !== mode || !Array.isArray(page.fingerprints)) return
  const keys = page.fingerprints
  if (keys.length > 16) return
  let previous = after ?? ''
  for (const key of keys) {
    if (typeof key !== 'string' || !/^[0-9a-f]{64}$/.test(key) || key <= previous) return
    previous = key
  }
  if (page.next !== null && (keys.length !== 16 || page.next !== previous)) return
  return {
    mode,
    fingerprints: [...keys],
    next: page.next,
    ...(page.summaries && { summaries: page.summaries }),
  }
}

function samePage(a: PreservedPage, b: PreservedPage) {
  return (
    a.mode === b.mode &&
    a.next === b.next &&
    a.fingerprints.length === b.fingerprints.length &&
    a.fingerprints.every((key, i) => key === b.fingerprints[i])
  )
}

export function preservedDialog(
  menu: HTMLDialogElement,
  mode: Mode,
  name: string,
  dispatch: (action: Action) => void,
  withdraw: () => void,
  transferLabel = 'Import & restore',
) {
  const dialog = document.createElement('dialog')
  dialog.className = 'preserved'
  dialog.ariaLabel = 'Preserved copies · ' + name
  dialog.innerHTML = `<header>
    <div><small>Preserved copies</small><h3></h3></div>
    <button class="closePreserved" autofocus>Close</button>
  </header>
  <div class="copies">
    <p>These copies keep older surveys, upgrades and mission progress separate from the previous local save. Export a flight, then use <span class="transferName"></span> to open it.</p>
    <div role="status" aria-atomic="true"></div>
    <ol></ol>
  </div>
  <footer></footer>`
  dialog.querySelector('h3')!.textContent = name
  dialog.querySelector('.transferName')!.textContent = transferLabel
  const close = dialog.querySelector('button')!
  const content = dialog.querySelector<HTMLElement>('.copies')!
  const status = dialog.querySelector<HTMLElement>('[role=status]')!
  const rows = dialog.querySelector('ol')!
  const footer = dialog.querySelector('footer')!
  let page: PreservedPage | undefined
  let after: string | null = null
  let number = 1
  let request: 'list' | 'export' | undefined

  function button(label: string, className: string, run: () => void) {
    const node = document.createElement('button')
    node.className = className
    node.textContent = label
    node.onclick = (e) => {
      if (dialog.open && dialog.contains(node) && !request && !document.hidden && e.detail <= 1)
        run()
    }
    return node
  }
  function reset(message: string) {
    close.focus()
    rows.ariaBusy = String(!!request)
    rows.replaceChildren()
    footer.replaceChildren()
    status.textContent = message
    content.scrollTop = 0
  }
  function restart() {
    footer.append(
      button(after ? 'First page' : 'Refresh list', 'restartPreserved', () => list(null)),
    )
  }
  function failure(message: string) {
    request = undefined
    page = undefined
    reset(message)
    restart()
  }
  function send(action: Extract<Action, { type: 'listPreserved' | 'exportPreserved' }>) {
    request = action.type === 'listPreserved' ? 'list' : 'export'
    reset(request === 'list' ? 'Finding preserved copies…' : 'Exporting preserved copy…')
    try {
      dispatch(action)
    } catch {
      if (dialog.open) failure('Request failed. Refresh the list to try again.')
    }
  }
  function list(cursor: string | null) {
    number = cursor === null ? 1 : number + 1
    after = cursor
    page = undefined
    send({ type: 'listPreserved', mode, after })
  }
  function render(current: PreservedPage, notice: string) {
    const count = current.fingerprints.length
    const copies = count === 1 ? '1 copy' : count + ' copies'
    const summary = count
      ? `Page ${number} · ${copies} · ${current.next ? 'More available' : 'End of list'}`
      : after
        ? 'No more preserved copies.'
        : 'No preserved copies for this slot.'
    reset([summary, notice].filter(Boolean).join('\n'))
    for (const fingerprint of current.fingerprints) {
      const row = document.createElement('li')
      const identity = document.createElement('div')
      const label = document.createElement('strong')
      const details = current.summaries?.[fingerprint]
      const description = details ? saveDescription(details) : 'Flight details unavailable'
      // The date is last. Keep any separators in a distant world's name intact.
      const date = description.lastIndexOf(' · ')
      label.textContent = date === -1 ? description : description.slice(0, date)
      identity.append(label)
      if (date !== -1) identity.append(description.slice(date + 3))
      const hash = document.createElement('div')
      hash.className = 'fingerprint'
      const code = document.createElement('code')
      code.textContent = fingerprint
      hash.append('SHA-256', code)
      identity.append(hash)
      const save = button('Export copy', 'exportPreserved', () => {
        send({ type: 'exportPreserved', mode, fingerprint })
      })
      save.ariaLabel = 'Export copy · ' + name + ' · ' + (details ? description : fingerprint)
      if (details) save.ariaDescription = 'SHA-256 · ' + fingerprint
      row.append(identity, save)
      rows.append(row)
    }
    restart()
    if (current.next) footer.append(button('Next page', 'nextPreserved', () => list(current.next)))
  }
  close.onclick = withdraw
  // The list scrolls independently of Close and the paging controls.
  dialog.onkeydown = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return
    if (e.key === 'PageDown') content.scrollTop += content.clientHeight * 0.85
    else if (e.key === 'PageUp') content.scrollTop -= content.clientHeight * 0.85
    else if (e.key === 'Home') content.scrollTop = 0
    else if (e.key === 'End') content.scrollTop = content.scrollHeight
    else return
    e.preventDefault()
  }
  dialog.oncancel = (e) => {
    e.preventDefault()
    withdraw()
  }
  menu.append(dialog)
  dialog.showModal()
  return {
    dialog,
    start: () => list(null),
    update(s: MenuSample) {
      // The owner fences overlapping reads, including same-mode reopens.
      // Unsolicited samples can invalidate an existing page but never open one.
      if (s.busy) return !!request
      if (!s.canListPreserved) return false
      const current = checkedPage(s.preserved, mode, after)
      if (!request) {
        if (page && (!current || !samePage(page, current)))
          failure('The list changed. Refresh it to check again.')
        return true
      }
      if (!current || (request === 'export' && (!page || !samePage(page, current)))) {
        failure(
          s.preserved
            ? 'Cannot verify this page. Refresh the list to try again.'
            : s.notice || 'Preserved copies unavailable. Try again.',
        )
        return true
      }
      request = undefined
      page = current
      render(current, s.notice)
      return true
    },
    dispose() {
      dialog.onkeydown = null
      close.onclick = dialog.oncancel = null
      dialog.close()
      dialog.remove()
    },
  }
}
