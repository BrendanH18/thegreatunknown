/* global document, localStorage, window, indexedDB */
// The homepage checks only guest keys. It never reads a flight, opens a
// pilot archive, calls Clerk or creates a database for a first-time guest.
{
  const key = document.currentScript.dataset.selection
  const header = document.querySelector('header [data-account]')
  const groups = document.querySelectorAll('.actions')
  const hero = document.querySelector('.hero-note')
  const defaultHero = hero?.textContent
  const note = document.querySelector('.launch-note')
  const hints = document.querySelectorAll('[data-guest-slot]')
  const database = 'thegreatunknown-archive'
  let generation = 0

  async function guestFlights() {
    try {
      if (
        indexedDB.databases &&
        !(await indexedDB.databases()).some(({ name }) => name === database)
      )
        return []
      return await new Promise((resolve) => {
        const request = indexedDB.open(database, 1)
        request.onupgradeneeded = () => request.transaction.abort()
        request.onblocked = request.onerror = () => resolve([])
        request.onsuccess = () => {
          const db = request.result
          try {
            const saved = []
            const tx = db.transaction('slots')
            tx.oncomplete = () => resolve(saved)
            tx.onabort = () => resolve([])
            const store = tx.objectStore('slots')
            for (const slot of ['sol', 'unknown', 'sandbox', ['autosave', 1]]) {
              const check = store.getKey(slot)
              check.onsuccess = () => {
                if (check.result !== undefined) saved.push(slot)
              }
            }
          } catch {
            resolve([])
          } finally {
            db.close()
          }
        }
      })
    } catch {
      return []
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
    const saved = selected ? [] : await guestFlights()
    if (generation !== current) return
    // An interruption copy enables Continue playing but its key doesn't identify a start.
    const returning = selected || saved.length > 0
    for (const hint of hints)
      hint.textContent = saved.includes(hint.dataset.guestSlot)
        ? 'Guest save · Continue or start over'
        : ''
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
    // A remembered account doesn't tell us whether it is still signed in.
    if (hero && key)
      hero.textContent = selected
        ? 'Cloud saves sync while signed in.'
        : returning
          ? 'Guest saves stay in this browser.'
          : defaultHero
    if (note)
      note.textContent = selected
        ? 'Flights autosave here. Cloud sync needs an internet connection and an active sign-in.'
        : returning
          ? 'Your guest flight autosaves in this browser.'
          : key
            ? 'Sign in to sync flights across devices automatically.'
            : 'Flights autosave in this browser.'
  }
  updateLinks()
  window.addEventListener('pageshow', updateLinks)
  window.addEventListener('focus', updateLinks)
  window.addEventListener('storage', (event) => {
    if (!event.key || event.key === key) updateLinks()
  })
}
