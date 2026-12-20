/* global document, localStorage, window */
// This is a local preference. Clerk verifies the
// session when the player opens the game or account page.
{
  const key = document.currentScript.dataset.selection
  const groups = document.querySelectorAll('.actions')
  const note = document.querySelector('.launch-note')
  function updateLinks() {
    let selected = false
    try {
      selected = !!localStorage.getItem(key)
    } catch {
      // Storage may be blocked. The guest route remains available.
    }
    for (const actions of groups) {
      const account = actions.querySelector('[data-account]')
      const play = actions.querySelector('[data-play]')
      if (!account || !play) continue
      account.href = selected ? '/account?manage' : '/account'
      account.textContent = selected ? 'Account' : 'Sign in and play'
      play.href = selected ? '/play' : '/play?intro=1'
      play.textContent = selected ? 'Continue playing' : 'Play as guest'
      // Keep the primary action first in keyboard order as well as on screen.
      const first = selected ? play : account
      if (actions.firstElementChild !== first) {
        if (document.activeElement === first) actions.append(actions.firstElementChild)
        else actions.prepend(first)
      }
    }
    if (note)
      note.textContent = selected
        ? 'Open Flights in the game to load a saved flight.'
        : 'Start with a guided flight. Sign in to keep your progress across devices.'
  }
  if (key) {
    updateLinks()
    window.addEventListener('pageshow', updateLinks)
    window.addEventListener('storage', (event) => {
      if (!event.key || event.key === key) updateLinks()
    })
  }
}
