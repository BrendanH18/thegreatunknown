import type { Random, Star, Vec3 } from '../core/contracts'
import { decay, expectation } from './density'
import { capacity, sideMetres as side } from './starSchema'

const tenPc = 3.085677581491367e17
const limit = (v: number) => (tenPc * tenPc) / decay(0.9210340371976183 * (v + 6))
const naked = limit(6.5)
const bright = limit(8)

// The brightest HYG absolute V is -0.682. Even that row would be
// fainter than V=6.5 at 900 ly, the minimum distance at this bound.
export function needsCatalogue({ x, y, z }: Vec3) {
  return x * x + y * y + z * z < 10000 * side * side
}

export function rank(star: Star, eye: Vec3) {
  const x = star.position.x - eye.x
  const y = star.position.y - eye.y
  const z = star.position.z - eye.z
  const square = x * x + y * y + z * z
  // Inverse apparent V flux up to a common scale, with no extinction.
  const dimness = square / decay(0.9210340371976183 * (star.absoluteMagnitude + 6))
  return { star, square, dimness }
}

export type Candidate = ReturnType<typeof rank>

export function observed(row: Candidate) {
  return row.square <= (22.5 * side) ** 2 || row.dimness <= naked
}

// Eight equal intervals of sin(latitude) by eight 45-degree wedges.
// This keeps the faint tail from being spent entirely towards a dense arm.
function sector({ star, square }: Candidate, eye: Vec3) {
  const x = star.position.x - eye.x
  const y = star.position.y - eye.y
  const z = star.position.z - eye.z
  const band = Math.min(7, Math.max(0, Math.floor(4 + (4 * z) / Math.sqrt(square))))
  return 8 * band + 4 * Number(x < 0) + 2 * Number(y < 0) + Number(Math.abs(x) < Math.abs(y))
}

export function thin(rows: Candidate[], eye: Vec3) {
  const sectors = Array.from({ length: 64 }, () => [] as Candidate[])
  const keep = []
  for (const row of rows) {
    if (row.square <= (3 * side) ** 2 || row.dimness <= bright || !row.star.id.startsWith('gen/'))
      keep.push(row)
    else sectors[sector(row, eye)]!.push(row)
  }
  for (const group of sectors) {
    group.sort((a, b) => a.dimness - b.dimness || (a.star.id < b.star.id ? -1 : 1))
    keep.push(...group.slice(0, 64))
  }
  return keep
}

type Axes = [number, number, number]
type Stars = readonly Star[]
type Cache = Map<string, Stars>
const pause = () => new Promise<void>((done) => setTimeout(done, 0))

// Refill a slot as soon as it settles, including cache hits. No more
// than four pending reads for a sample. Consume in plan order even if
// catalogue, empty and generated groups arrive out of order.
export async function readWindow<T>(
  items: T[],
  signal: AbortSignal,
  read: (item: T) => Stars | Promise<Stars>,
) {
  const groups = new Array<Stars>(items.length)
  let next = 0
  async function lane() {
    while (next < items.length) {
      signal.throwIfAborted()
      const i = next++
      groups[i] = await read(items[i]!)
    }
  }
  await wait(Promise.all(Array.from({ length: Math.min(4, items.length) }, lane)), signal)
  signal.throwIfAborted()
  return groups
}

// Release the caller and its staging map even on a stalled worker. Shared
// loads can finish for other consumers. Only disposal cancels those jobs.
export function wait<T>(task: Promise<T>, signal: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    const cancel = () => reject(signal.reason)
    if (signal.aborted) cancel()
    else signal.addEventListener('abort', cancel, { once: true })
    task.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel))
  })
}

// Choose one canonical cell from each world-aligned block. Neighbouring
// observers share the draws. Only the spherical inclusion test moves.
// Fork keys are independent. If even the closest possible centre misses
// the observer's sphere, or the farthest stays inside HYG, skip the hash.
function closest(start: number, step: number, eye: number) {
  return Math.max(0, start + 0.5 - eye, eye - (start + step - 0.5)) ** 2
}

function farthest(start: number, step: number) {
  return Math.max(-start - 0.5, start + step - 0.5) ** 2
}

async function plan(eye: Vec3, random: Random, signal: AbortSignal) {
  const x = eye.x / side,
    y = eye.y / side,
    z = eye.z / side
  const mean = expectation(x - 0.5, y - 0.5, z - 0.5).mean
  const scale = Math.min(1, Math.sqrt(3 / mean))
  const cells = new Map<string, Axes>()
  let work = 0
  let slice = performance.now()
  for (const step of [1, 2, 4]) {
    const radius = (step === 1 ? 7.25 : step === 2 ? 13 : 24) * scale
    const low = (v: number) => Math.max(-32768, Math.floor((v - radius) / step) * step)
    const high = (v: number) => Math.min(32767, v + radius)
    for (let a = low(x); a <= high(x); a += step)
      for (let b = low(y); b <= high(y); b += step)
        for (let c = low(z); c <= high(z); c += step) {
          if (++work % 256 === 0 && performance.now() - slice >= 3) {
            await pause()
            signal.throwIfAborted()
            slice = performance.now()
          }
          if (
            step > 1 &&
            (closest(a, step, x) + closest(b, step, y) + closest(c, step, z) > radius * radius ||
              farthest(a, step) + farthest(b, step) + farthest(c, step) <= 81)
          )
            continue
          const draw = step === 1 ? 0 : random.fork([step, a, b, c].join(',')).uint32()
          const i = a + (draw & (step - 1))
          const j = b + ((draw >>> 2) & (step - 1))
          const k = c + ((draw >>> 4) & (step - 1))
          if (
            (i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2 + (k + 0.5 - z) ** 2 > radius * radius ||
            (Math.abs(i - Math.floor(x)) <= 2 &&
              Math.abs(j - Math.floor(y)) <= 2 &&
              Math.abs(k - Math.floor(z)) <= 2) ||
            // A centre within 90 ly guarantees the entire cell is in HYG.
            (i + 0.5) ** 2 + (j + 0.5) ** 2 + (k + 0.5) ** 2 <= 81
          )
            continue
          cells.set([i, j, k].join(','), [i, j, k])
          if (cells.size === 4096) return [...cells]
        }
  }
  return [...cells]
}

// Keep one successful plan's immutable cell groups. A replacement owns
// its own bounded staging map. Rejected requests can never publish it.
export function skyDepth(
  random: Random,
  cell: (x: number, y: number, z: number, signal: AbortSignal) => Promise<Stars>,
) {
  let previous: Cache = new Map()
  let hits = 0
  let retained = 0
  let planMs = 0
  async function extend(eye: Vec3, signal: AbortSignal, add: (star: Star) => void) {
    const start = performance.now()
    const keys = await plan(eye, random, signal)
    const planned = performance.now() - start
    const next: Cache = new Map()
    let reused = 0
    let stars = 0
    let slice = performance.now()
    for (let i = 0; i < keys.length && stars < 24576;) {
      signal.throwIfAborted()
      // Preserve the exact four-cell cutoff. Earlier waves in this
      // window cannot cross it even with all 4,049 catalogue rows.
      const waves = Math.max(1, Math.min(8, Math.ceil((24576 - stars - 4049) / (4 * capacity))))
      const chunk = keys.slice(i, i + 4 * waves)
      const groups = await readWindow(
        chunk,
        signal,
        ([key, axes]) => previous.get(key) ?? cell(...axes, signal),
      )
      signal.throwIfAborted()
      i += chunk.length
      for (const [j, group] of groups.entries()) {
        const key = chunk[j]![0]
        if (previous.has(key)) reused++
        next.set(key, group)
        stars += group.length
        for (const star of group) if (star.id.startsWith('gen/')) add(star)
      }
      // An empty halo can now resolve entirely in microtasks. Give
      // input and cancellation a turn even with no worker replies.
      if (performance.now() - slice >= 4 && groups.every((group) => group.length === 0)) {
        await pause()
        slice = performance.now()
      }
    }
    signal.throwIfAborted()
    // Commit from the same synchronous turn as the public batch.
    return () => {
      previous = next
      hits = reused
      retained = stars
      planMs = planned
    }
  }
  return {
    extend,
    stats: () => ({ depthCells: previous.size, depthHits: hits, depthStars: retained, planMs }),
    dispose() {
      previous.clear()
      hits = retained = planMs = 0
    },
  }
}
