import type { Subsystem } from '../contracts'

export interface Entities<T> extends Subsystem {
  spawn(): number | undefined
  get(id: number): T | undefined
  remove(id: number): boolean
  each(visit: (components: T, id: number) => void | 'remove'): void
}

/** One fixed component bundle per entity. Handles are local to this store.
 * Make empty rows. Acquire resources only while live and release them on reset.
 * Borrow rows only until removal. */
export function createEntities<T extends object>(
  capacity: number,
  make: () => T,
  reset: (components: T) => void,
): Entities<T> {
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 0xffffffff) {
    throw new RangeError('Invalid entity capacity')
  }
  let sparse = new Uint32Array(capacity)
  const rows = Array.from({ length: capacity }, (_, slot) => {
    sparse[slot] = slot
    return { id: capacity + slot, components: make() }
  })
  let size = 0
  let busy = false
  let disposed = false
  let overflow = 0
  let retired = 0

  function index(id: number) {
    if (disposed || !Number.isSafeInteger(id) || id < capacity) return -1
    const i = sparse[id % capacity]!
    return i < size && rows[i]!.id === id ? i : -1
  }

  function checkIdle() {
    if (busy) throw new Error('Structural change or nested entity pass')
    if (disposed) throw new Error('Entity store disposed')
  }

  // Live prefix, free suffix. Move the last live row into the hole.
  function erase(i: number) {
    const old = rows[i]!
    const last = rows[--size]!
    rows[i] = last
    sparse[last.id % capacity] = i
    rows[size] = old
    sparse[old.id % capacity] = size
    old.id += capacity
    let clean = false
    try {
      reset(old.components)
      clean = true
    } finally {
      // Never reuse a dirty bundle or wrap a generation onto a stale handle.
      if (!clean || !Number.isSafeInteger(old.id)) {
        const spare = rows.pop()!
        if (spare !== old) {
          rows[size] = spare
          sparse[spare.id % capacity] = size
        }
        retired++
      }
    }
  }

  return {
    spawn() {
      checkIdle()
      if (size < rows.length) return rows[size++]!.id
      overflow++
      return undefined
    },
    get(id) {
      const i = index(id)
      return i < 0 ? undefined : rows[i]!.components
    },
    remove(id) {
      checkIdle()
      const i = index(id)
      if (i < 0) return false
      busy = true
      try {
        erase(i)
        return true
      } finally {
        busy = false
      }
    },
    each(visit) {
      checkIdle()
      busy = true
      try {
        for (let i = 0; i < size;) {
          const row = rows[i]!
          if (visit(row.components, row.id) === 'remove') erase(i)
          else i++
        }
      } finally {
        busy = false
      }
    },
    stats: () => ({ capacity, size, retired, overflow, disposed }),
    dispose() {
      if (disposed) return
      checkIdle()
      disposed = true
      const errors = []
      while (size) {
        try {
          erase(size - 1)
        } catch (error) {
          errors.push(error)
        }
      }
      rows.length = 0
      sparse = new Uint32Array(0)
      if (errors.length) throw new AggregateError(errors, 'Entity cleanup failed')
    },
  }
}
