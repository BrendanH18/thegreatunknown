// Loading a module is a browser-wide operation. It cannot be aborted.
// Keep at most one listener on it, and never attach a flight to a pending import.
type Entry = { mountReturn: () => void }

export function visualEntry(load: () => Promise<Entry>) {
  let state: 'cold' | 'checking' | 'failed' | 'ready' = 'cold'
  let mount: Entry['mountReturn'] | undefined
  let waiting: (() => void) | undefined

  function settled(entry?: Entry) {
    if (state !== 'checking') return
    mount = entry?.mountReturn
    state = typeof mount === 'function' ? 'ready' : 'failed'
    waiting?.()
  }

  function check(signal: AbortSignal): Promise<boolean> {
    if (signal.aborted || waiting) return Promise.resolve(false)
    if (state !== 'cold' && state !== 'checking') return Promise.resolve(state === 'ready')
    return new Promise((resolve) => {
      const end = performance.now() + 25000
      const timer = setTimeout(finish, 25000)
      function finish() {
        if (waiting !== finish) return
        waiting = undefined
        clearTimeout(timer)
        signal.removeEventListener('abort', finish)
        resolve(!signal.aborted && state === 'ready' && performance.now() < end)
      }
      waiting = finish
      signal.addEventListener('abort', finish, { once: true })
      if (state === 'cold') {
        state = 'checking'
        void Promise.resolve()
          .then(load)
          .then(settled)
          .catch(() => settled())
      }
    })
  }
  function start() {
    if (state !== 'ready' || !mount) throw Error('Display not ready')
    mount()
  }
  return Object.freeze({ check, start, failed: () => state === 'failed' })
}
