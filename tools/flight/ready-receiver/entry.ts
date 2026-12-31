import { stallLimit } from '../../../src/core/stall'

// Loading a module is a browser-wide operation. It cannot be aborted and
// reports no progress. Read the large library as an ordinary download first,
// then import it from the browser's cache. Only that download can be slow.
// Keep at most one listener on the import, and never attach a flight to it.
type Entry = { mountReturn: () => void }
type Download = (signal: AbortSignal, progress: () => void) => Promise<void>

export function visualEntry(load: () => Promise<Entry>, download: Download) {
  type State = 'cold' | 'checking' | 'failed' | 'ready'
  let state: State = 'cold'
  let mount: Entry['mountReturn'] | undefined
  let waiting: (() => void) | undefined
  let attempt: object | undefined
  let cached = false
  let took = 0
  let stalled = false

  function settled(entry?: Entry) {
    if (state !== 'checking') return
    mount = entry?.mountReturn
    state = typeof mount === 'function' ? 'ready' : 'failed'
    waiting?.()
  }

  async function check(signal: AbortSignal): Promise<boolean> {
    if (signal.aborted || attempt) return false
    if (state === 'ready' || state === 'failed') return state === 'ready'
    const id = (attempt = {})
    const limit = stallLimit(25000)
    const stop = AbortSignal.any([signal, limit.signal])
    // Release the attempt inside the abort itself. A new request can follow
    // a cancelled one before the browser reports that its download ended.
    let end!: () => void
    const stopped = new Promise<void>((resolve) => {
      end = () => {
        if (attempt === id) attempt = waiting = undefined
        limit.clear()
        resolve()
      }
    })
    stop.addEventListener('abort', end, { once: true })
    try {
      if (!cached) {
        const began = performance.now()
        await Promise.race([download(stop, () => limit.touch()), stopped])
        stop.throwIfAborted()
        cached = true
        took = performance.now() - began
      }
      // A private window may keep no cache, so the import downloads the
      // library again. Allow for the time that has just been measured.
      limit.touch(2 * took)
      if (state === 'cold') {
        state = 'checking'
        void Promise.resolve()
          .then(load)
          .then(settled)
          .catch(() => settled())
      }
      if (state === 'checking') {
        const loaded = new Promise<void>((resolve) => {
          waiting = resolve
        })
        await Promise.race([loaded, stopped])
      }
      stop.throwIfAborted()
      return (state as State) === 'ready'
    } catch (error) {
      if (signal.aborted) return false
      // The browser still holds a silent import, so another attempt can only
      // wait for the same one. After a second silence, offer a fresh page.
      if (state === 'checking') {
        if (stalled) {
          state = 'failed'
          return false
        }
        stalled = true
      }
      throw limit.reason(error)
    } finally {
      stop.removeEventListener('abort', end)
      end()
    }
  }
  function start() {
    if (state !== 'ready' || !mount) throw Error('Display not ready')
    mount()
  }
  return Object.freeze({ check, start, failed: () => state === 'failed' })
}
