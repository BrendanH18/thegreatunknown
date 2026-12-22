/* global document, localStorage, window, indexedDB */
// The homepage checks only guest keys. It never reads a flight, opens a
// pilot archive, calls Clerk or creates a database for a first-time guest.
{
  const key = document.currentScript.dataset.selection
  const header = document.querySelector('header [data-account]')
  const groups = document.querySelectorAll('.actions')
  const note = document.querySelector('.launch-note')
  const database = 'thegreatunknown-archive'
  let generation = 0

  async function guestFlight() {
    try {
      if (
        indexedDB.databases &&
        !(await indexedDB.databases()).some(({ name }) => name === database)
      )
        return false
      return await new Promise((resolve) => {
        const request = indexedDB.open(database, 1)
        request.onupgradeneeded = () => request.transaction.abort()
        request.onblocked = request.onerror = () => resolve(false)
        request.onsuccess = () => {
          const db = request.result
          try {
            const tx = db.transaction('slots')
            tx.oncomplete = tx.onabort = () => resolve(false)
            const store = tx.objectStore('slots')
            for (const slot of ['sol', 'unknown', 'sandbox', ['autosave', 1]]) {
              const check = store.getKey(slot)
              check.onsuccess = () => {
                if (check.result !== undefined) resolve(true)
              }
            }
          } catch {
            resolve(false)
          } finally {
            db.close()
          }
        }
      })
    } catch {
      return false
    }
  }

  async function updateLinks() {
    const current = ++generation
    let selected = false
    try {
      selected = !!key && /^user_[A-Za-z0-9_-]{1,128}$/.test(localStorage.getItem(key))
    } catch {
      // Storage may be blocked. The guest route remains available.
    }
    const returning = selected || (await guestFlight())
    if (generation !== current) return
    if (header && key) {
      header.href = selected ? '/account?manage' : '/account'
      header.textContent = selected ? 'Account' : 'Sign in'
    }
    for (const actions of groups) {
      const account = actions.querySelector('[data-account]')
      const play = actions.querySelector('[data-play]')
      if (!account || !play) continue
      if (key) {
        account.href = selected ? '/account?manage' : '/account?signup'
        account.textContent = selected ? 'Account' : 'Get started'
      }
      play.href = returning ? '/play' : '/play?intro=1'
      play.textContent = returning ? 'Continue playing' : key ? 'Play as guest' : 'Play now'
      // Keep the primary action first in keyboard order as well as on screen.
      const first = returning ? play : account
      if (actions.firstElementChild !== first) {
        if (document.activeElement === first) actions.append(actions.firstElementChild)
        else actions.prepend(first)
      }
    }
    if (note)
      note.textContent = selected
        ? 'Manual saves sync to your account. Autosaves stay on this device.'
        : returning
          ? 'Your guest flight is saved on this device.'
          : key
            ? 'Sign in to save your sessions to the cloud.'
            : 'Play in your browser. No installation required.'
  }
  updateLinks()
  window.addEventListener('pageshow', updateLinks)
  window.addEventListener('focus', updateLinks)
  window.addEventListener('storage', (event) => {
    if (!event.key || event.key === key) updateLinks()
  })
}
