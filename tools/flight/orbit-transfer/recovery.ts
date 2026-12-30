// A query can select the flight document at / on the public host.
export function flightPath(win: Window = window) {
  return win.location.pathname + win.location.search
}

// Start through the normal game boot. A fragment selects a menu, never
// flight state. No campaign slot or tutorial preference is written.
export function restart(fragment = '', win: Window = window) {
  // This is still the pilot's flight entry. Dropping flightStarted would
  // send a guest without saves back to the first-flight briefing.
  const state =
    fragment === '#fresh-orbit' ? { ...win.history.state, earthRestart: true } : win.history.state
  win.history.replaceState(state, '', flightPath(win) + fragment)
  win.location.reload()
}

export function recovery(message: string) {
  const notice = document.createElement('section')
  notice.id = 'return-ended'
  notice.setAttribute('aria-label', 'Earth Return')
  const reason = document.createElement('p')
  reason.setAttribute('role', 'status')
  reason.textContent = message + '. Saved flights are unchanged.'
  const again = document.createElement('button')
  again.textContent = 'Restart'
  again.onclick = () => restart()
  const menu = document.createElement('button')
  menu.textContent = 'Return to menu'
  menu.onclick = () => restart('#flights')
  notice.append(reason, again, menu)
  document.body.replaceChildren(notice)
  again.focus()
}
