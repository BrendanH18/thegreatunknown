import type { Subsystem } from '../contracts'

export interface Lease<T> {
  readonly value: T
  release(): void
}

export interface Assets<K, T> extends Subsystem {
  /** Signal cancels a pending request. After resolution the caller owns a lease. */
  acquire(key: K, signal?: AbortSignal): Promise<Lease<T>>
}

interface Waiter<T> {
  finish(lease: Lease<T> | undefined, error?: unknown): void
}

interface Entry<T> {
  controller: AbortController
  waiting: Set<Waiter<T>>
  value?: T
  refs: number
}

/** No idle cache. Count abandoned loads against capacity until they settle. */
export function createAssets<K, T extends object>(
  capacity: number,
  load: (key: K, signal: AbortSignal) => Promise<T>,
  destroy: (value: T) => void,
): Assets<K, T> {
  if (!Number.isSafeInteger(capacity) || capacity < 1) throw new RangeError('Invalid asset limit')
  const entries = new Map<K, Entry<T>>()
  const stats = {
    loading: 0,
    ready: 0,
    waiting: 0,
    leases: 0,
    failures: 0,
    cleanupErrors: 0,
    disposed: false,
  }

  function cancelled() {
    return new DOMException('Asset request cancelled', 'AbortError')
  }

  function free(value: T) {
    try {
      destroy(value)
    } catch {
      // Cleanup can run long after the last requester has left.
      stats.cleanupErrors++
    }
  }

  function close(key: K, entry: Entry<T>) {
    entries.delete(key)
    if (entry.value) {
      const value = entry.value
      delete entry.value
      stats.ready--
      stats.leases -= entry.refs
      entry.refs = 0
      free(value)
    } else {
      for (const waiter of entry.waiting) waiter.finish(undefined, cancelled())
      entry.controller.abort()
    }
  }

  function grant(key: K, entry: Entry<T>): Lease<T> {
    entry.refs++
    stats.leases++
    let released = false
    return {
      get value() {
        if (released || !entry.value) throw new Error('Expired asset lease')
        return entry.value
      },
      release() {
        if (released || !entry.value) return
        released = true
        stats.leases--
        if (--entry.refs === 0) close(key, entry)
      },
    }
  }

  async function start(key: K, entry: Entry<T>) {
    stats.loading++
    let value: T
    try {
      value = await load(key, entry.controller.signal)
      if (value == null) throw new TypeError('Missing asset')
    } catch (error) {
      stats.loading--
      if (entries.get(key) !== entry) return
      entries.delete(key)
      stats.failures++
      for (const waiter of entry.waiting) waiter.finish(undefined, error)
      return
    }
    stats.loading--
    if (entries.get(key) !== entry) return free(value)
    entry.value = value
    stats.ready++
    for (const waiter of entry.waiting) waiter.finish(grant(key, entry))
  }

  return {
    acquire(key, signal) {
      return new Promise<Lease<T>>((resolve, reject) => {
        if (stats.disposed || signal?.aborted) throw cancelled()
        const existing = entries.get(key)
        if (existing?.value) return resolve(grant(key, existing))
        if (!existing && stats.loading + stats.ready >= capacity) {
          throw new RangeError('Asset limit reached')
        }
        const entry: Entry<T> = existing ?? {
          controller: new AbortController(),
          waiting: new Set(),
          refs: 0,
        }
        const waiter: Waiter<T> = {
          finish(lease, error) {
            entry.waiting.delete(waiter)
            stats.waiting--
            signal?.removeEventListener('abort', cancel)
            if (lease) resolve(lease)
            else reject(error)
          },
        }
        function cancel() {
          waiter.finish(undefined, cancelled())
          if (!entry.waiting.size) close(key, entry)
        }
        signal?.addEventListener('abort', cancel, { once: true })
        entry.waiting.add(waiter)
        stats.waiting++
        if (!existing) {
          entries.set(key, entry)
          void start(key, entry)
        }
      })
    },
    stats: () => stats,
    dispose() {
      stats.disposed = true
      for (const [key, entry] of entries) close(key, entry)
    },
  }
}
