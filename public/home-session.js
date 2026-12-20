/* global document, localStorage, window */
// This is a local preference. Clerk verifies the
// session when the player opens the game or account page.
{
  const key = document.currentScript.dataset.selection
  const account = document.querySelector('[data-account]')
  const play = document.querySelector('[data-play]')
  function updateLinks() {
    let selected = false
    try {
      selected = !!localStorage.getItem(key)
    } catch {
      // Storage may be blocked. The guest route remains available.
    }
    account.href = selected ? '/account?manage' : '/account'
    account.textContent = selected ? 'Manage account' : 'Sign in and play'
    play.textContent = selected ? 'Continue playing' : 'Play as guest'
  }
  if (account && play && key) {
    updateLinks()
    window.addEventListener('pageshow', updateLinks)
    window.addEventListener('storage', updateLinks)
  }
}
