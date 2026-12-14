import type { Borrowed, Burn, Discovery, Settings, Subsystem, Vec3 } from '../contracts'

interface Contact {
  bodyId: string
  localPosition: Vec3
  speed: number
}

type Listener<T> = (payload: Borrowed<T>) => void

interface Channel<T> {
  on(listener: Listener<T>): () => void
  emit(payload: Borrowed<T>): void
}

export interface Events extends Subsystem {
  readonly contact: Channel<Contact>
  readonly discovery: Channel<Discovery>
  readonly burn: Channel<Burn>
  readonly settings: Channel<Settings>
}

/** Synchronous borrowed notifications. Duplicate listeners share one subscription. */
export function createEvents(): Events {
  const stats = { emitted: 0, listeners: 0, failures: 0, disposed: false }
  const clear: (() => void)[] = []

  function channel<T>(): Channel<T> {
    type Slot = { listener: Listener<T> | undefined; off(): void }
    const slots: Slot[] = []
    let depth = 0
    let dirty = false

    function compact() {
      if (depth || !dirty) return
      let end = 0
      for (const slot of slots) if (slot.listener) slots[end++] = slot
      slots.length = end
      dirty = false
    }

    clear.push(() => {
      for (const slot of slots) slot.listener = undefined
      slots.length = 0
    })
    return {
      on(listener) {
        if (stats.disposed) throw new Error('Event bus disposed')
        for (const slot of slots) if (slot.listener === listener) return slot.off
        const slot: Slot = {
          listener,
          off() {
            if (!slot.listener || stats.disposed) return
            slot.listener = undefined
            stats.listeners--
            dirty = true
            compact()
          },
        }
        slots.push(slot)
        stats.listeners++
        return slot.off
      },
      emit(payload) {
        if (stats.disposed) return
        stats.emitted++
        depth++
        let errors: unknown[] | undefined
        // Nested calls see additions immediately. This delivery keeps its original end.
        const end = slots.length
        for (let i = 0; i < end && !stats.disposed; i++) {
          const listener = slots[i]!.listener
          try {
            listener?.(payload)
          } catch (error) {
            stats.failures++
            errors ??= []
            errors.push(error)
          }
        }
        depth--
        compact()
        if (errors) throw new AggregateError(errors, 'Notification failed')
      },
    }
  }

  return {
    contact: channel<Contact>(),
    discovery: channel<Discovery>(),
    burn: channel<Burn>(),
    settings: channel<Settings>(),
    stats: () => stats,
    dispose() {
      stats.disposed = true
      for (const reset of clear) reset()
      stats.listeners = 0
    },
  }
}
