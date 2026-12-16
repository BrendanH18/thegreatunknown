import type { Settings } from '../core/contracts'
import { limits } from '../core/runtime/residency'

type Preset = Settings['preset']
const MiB = 1024 * 1024
const classes = ['texture', 'geometry', 'target', 'total'] as const
function charge(texture = 0, geometry = 0, target = 0) {
  return { texture, geometry, target, total: texture + geometry + target }
}
type Charge = ReturnType<typeof charge>

// Partition even the smallest budget before constructing a second context.
// Include engine placeholders, uniforms and padding outside the scene walk.
// Those margins belong to each device separately.
const temporary = charge(8 * MiB, 12 * MiB, 10 * MiB)
const margin = MiB
function main(preset: Preset) {
  const l = limits[preset]
  return charge(
    l.texture - temporary.texture,
    l.geometry - temporary.geometry,
    l.target - temporary.target,
  )
}
interface Slot {
  preset: Preset
  cap: Charge
  lower?: Charge
  used: Charge
  state: 'reserved' | 'bound' | 'retiring'
  adopted: boolean
  presented: boolean
}
function refusal(
  reason: string,
  alternative = 'Keep flying and retry after the previous graphics device retires.',
) {
  return { ok: false as const, reason, alternative }
}
const ok = { ok: true as const }
function exceeds(a: Charge, b: Charge, limit: Charge) {
  for (const kind of classes) {
    const amount = a[kind] + b[kind]
    if (amount > limit[kind]) return `${kind} needs ${amount} bytes, limit ${limit[kind]}`
  }
  return ''
}
const zero = charge()

/** One root, at most two devices. Slots hold numbers only, never a renderer,
 * canvas, rejection, release promise or callback into a departed flight. */
export function createReservations() {
  const held = new Set<Slot>()
  const peak = charge()
  const measuredPeak = charge()
  function totals(key: 'used' | 'cap') {
    const result = charge()
    for (const item of held) for (const kind of classes) result[kind] += item[key][kind]
    return result
  }
  function record() {
    const current = totals('cap')
    for (const kind of classes) peak[kind] = Math.max(peak[kind], current[kind])
  }
  function stats() {
    return {
      devices: held.size,
      retiring: [...held].filter((s) => s.state === 'retiring').length,
      charged: totals('cap'),
      measured: totals('used'),
      peak: { ...peak },
      measuredPeak: { ...measuredPeak },
      views: [...held].map((s) => ({
        preset: s.preset,
        state: s.state,
        adopted: s.adopted,
        preview: s.cap === temporary,
        downgrading: !!s.lower,
        measured: { ...s.used },
        charged: { ...s.cap },
      })),
    }
  }
  function reserve(preset: Preset) {
    const first = held.values().next().value
    if (
      first &&
      (held.size !== 1 || !first.adopted || first.state !== 'bound' || first.cap === temporary)
    )
      return refusal('A graphics reservation, promotion or retirement is still pending.')
    if (first?.lower)
      return refusal(
        'The previous preset still has resources in use.',
        'Keep flying at the current preset until the compact maps are ready.',
      )
    const cap = first ? temporary : main(preset)
    const reason = exceeds(totals('cap'), cap, limits[first?.preset ?? preset])
    if (reason)
      return refusal(reason, 'Keep the existing view and retry at a smaller display scale.')
    const slot: Slot = {
      preset,
      cap,
      used: charge(),
      state: 'reserved',
      adopted: false,
      presented: false,
    }
    held.add(slot)
    record()
    let resolve!: () => void, reject!: () => void
    const done = new Promise<void>((yes, no) => {
      resolve = yes
      reject = () => no(Error('Graphics retirement failed'))
    })
    void done.catch(() => {})
    function release() {
      held.delete(slot)
      resolve()
    }
    function measurePeak() {
      for (const kind of classes) {
        let sum = 0
        for (const item of held) sum += item.used[kind]
        measuredPeak[kind] = Math.max(measuredPeak[kind], sum)
      }
    }
    function writable() {
      if (!held.has(slot) || slot.state !== 'bound') return false
      // The prepared flight owns the upload interval. The frozen source
      // still owns its complete storage through its final device fence.
      return held.size === 1 || slot.cap === temporary
    }
    const ticket = {
      done,
      get adopted() {
        return slot.adopted
      },
      get preview() {
        return slot.cap === temporary
      },
      get preset() {
        return slot.preset
      },
      get texture() {
        return slot.cap.texture - margin
      },
      get geometry() {
        return slot.cap.geometry - margin
      },
      get target() {
        return (slot.lower ?? slot.cap).target
      },
      get upload() {
        let value = limits[slot.preset].upload
        for (const item of held) value = Math.min(value, limits[item.preset].upload)
        return value
      },
      writable,
      configure(next: Preset) {
        if (!writable()) throw Error('Inactive graphics reservation')
        if (slot.preset === next) return
        slot.preset = next
        slot.presented = false
        if (slot.cap === temporary) return
        // C1102 may still own 8192 maps during an in-place downgrade.
        // Lower uploads and display size immediately. Keep the old charge
        // and block new reservations until the scene fits the smaller tier.
        const desired = main(next)
        if (slot.cap.total > desired.total) slot.lower = desired
        else {
          delete slot.lower
          slot.cap = desired
          record()
        }
      },
      cancel() {
        if (slot.state === 'reserved') release()
      },
      bind() {
        if (!held.has(slot) || slot.state !== 'reserved')
          throw Error('Invalid or reused graphics ticket')
        slot.state = 'bound'
      },
      retire(pending: Promise<void>) {
        if (!held.has(slot) || slot.state !== 'bound') return
        slot.state = 'retiring'
        // A failed cleanup cannot certify release. Fail closed.
        void pending.then(release, reject)
      },
      resized(target: number) {
        if (!writable() || !Number.isSafeInteger(target) || target < 0 || target > this.target)
          throw RangeError('Graphics target reservation exceeded')
        slot.presented = false
        slot.used.total += target - slot.used.target
        slot.used.target = target
        measurePeak()
      },
      measure(texture: number, geometry: number, target: number) {
        if (
          !writable() ||
          !Number.isSafeInteger(texture + geometry + target) ||
          Math.min(texture, geometry, target) < 0 ||
          texture > this.texture ||
          geometry > this.geometry ||
          target > this.target
        )
          throw RangeError('Graphics scene reservation exceeded')
        const used = slot.used
        used.texture = texture
        used.geometry = geometry
        used.target = target
        used.total = texture + geometry + target
        measurePeak()
        if (
          slot.lower &&
          texture + margin <= slot.lower.texture &&
          geometry + margin <= slot.lower.geometry
        ) {
          slot.cap = slot.lower
          delete slot.lower
        }
      },
      presented(ready: boolean) {
        slot.presented = ready
      },
      adopt() {
        if (!writable() || !slot.presented || slot.adopted)
          return refusal(
            'No fresh ready frame for this graphics reservation.',
            'Keep flying or redraw the prepared view and retry.',
          )
        if (slot.cap === temporary && held.size !== 2)
          return refusal(
            'The original view was retired before adoption.',
            'Reopen the flight from the current record.',
          )
        for (const other of held) {
          if (other === slot) continue
          if (!other.adopted || other.state !== 'bound')
            return refusal('The original view is no longer available.')
          const reason = exceeds(slot.cap, other.cap, limits[other.preset])
          if (reason) return refusal(reason)
        }
        slot.adopted = true
        return ok
      },
      promote() {
        if (!writable() || !slot.adopted || held.size !== 1 || slot.cap !== temporary)
          return refusal(
            'Promotion needs the adopted preview and a fully retired source.',
            'Keep the temporary view until retirement completes.',
          )
        const next = main(slot.preset)
        const reason = exceeds(slot.used, zero, next)
        if (reason) return refusal(reason, 'Stay in the temporary view and choose a smaller scale.')
        slot.cap = next
        slot.presented = false
        record()
        return ok
      },
    }
    return { ok: true as const, ticket }
  }
  return { reserve, stats }
}
export type GraphicsTicket = Extract<
  ReturnType<ReturnType<typeof createReservations>['reserve']>,
  { ok: true }
>['ticket']
