import { patchBytes, type Patch } from '../planet/ground/contact'
import {
  sameSite,
  snapshot,
  type Command,
  type ContactSite,
  type Reply,
} from './contactWorkerProtocol'

type Status = 'ready' | 'cancelled' | 'failed'
interface Job {
  id: number
  site: ContactSite
  finish: (status: Status) => void
}

function complete(p: Patch, site: ContactSite) {
  const { x, y, z } = site.axis
  const length = Math.hypot(x, y, z)
  const arrays = [p.vertices, p.indices, p.excluded]
  return (
    p.kind === site.kind &&
    p.radius === site.radius &&
    Object.is(p.seed, site.seed) &&
    p.up.x === x / length &&
    p.up.y === y / length &&
    p.up.z === z / length &&
    [
      p.height,
      p.peakError,
      p.peakGrade,
      p.east.x,
      p.east.y,
      p.east.z,
      p.north.x,
      p.north.y,
      p.north.z,
    ].every(Number.isFinite) &&
    p.vertices instanceof Float32Array &&
    p.vertices.length === 129 * 129 * 3 &&
    p.indices instanceof Uint32Array &&
    p.indices.length === 32768 * 3 &&
    p.excluded instanceof Uint8Array &&
    p.excluded.length === 32768 &&
    arrays.every((a) => a.buffer instanceof ArrayBuffer && a.byteLength === a.buffer.byteLength) &&
    new Set(arrays.map((a) => a.buffer)).size === 3
  )
}

export function startContactWorker() {
  return new Worker(new URL('../workers/contact.worker.ts', import.meta.url), { type: 'module' })
}

/** One writer and one replaceable scalar request. A ready ticket owns no
 * bytes itself. The owner must take the sole result against live inputs. */
export function createContactWorker(start = startContactWorker) {
  let worker: Worker | undefined
  let writer: Job | undefined
  let latest: Job | undefined
  let mesh: Patch | undefined
  let serial = 0,
    generation = 0
  let watchdog: ReturnType<typeof setTimeout> | undefined
  let suspended = false,
    disposed = false
  let cancelAt: number | undefined
  const counters = {
    workers: 0,
    started: 0,
    cancelled: 0,
    failed: 0,
    drained: 0,
    transferredBytes: 0,
    taken: 0,
    lastBuildMs: 0,
    lastDrainMs: 0,
    peakBytes: 0,
  }

  function stop() {
    clearTimeout(watchdog)
    if (worker) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null
      worker.terminate()
    }
    worker = undefined
    writer = undefined
    mesh = undefined
    cancelAt = undefined
  }

  function fail() {
    counters.failed++
    if (!writer || latest === writer) {
      latest?.finish('failed')
      latest = undefined
    }
    stop()
    pump()
  }

  function send(command: Command) {
    try {
      worker!.postMessage(command)
    } catch {
      fail()
    }
  }

  function pump() {
    if (writer || !latest || mesh) return
    writer = latest
    counters.peakBytes = patchBytes
    if (!worker) {
      try {
        const instance = start()
        worker = instance
        counters.workers++
        instance.onmessage = ({ data }: MessageEvent<Reply>) => {
          if (worker !== instance) return
          try {
            receive(data)
          } catch {
            fail()
          }
        }
        instance.onerror = instance.onmessageerror = (event: Event) => {
          event.preventDefault()
          if (worker === instance) fail()
        }
      } catch {
        fail()
        return
      }
    }
    const { id, site } = writer
    watchdog = setTimeout(() => {
      if (writer?.id === id) fail()
    }, 10000)
    send({ type: 'build', id, site })
  }

  function receive(reply: Reply) {
    // Another request may already be queued when the previous transfer
    // crosses our cancel message. Drain both messages before reusing the lane.
    if (!writer || writer.id !== reply.id) return
    switch (reply.type) {
      case 'started':
        counters.started++
        return
      case 'mesh':
        if (
          mesh ||
          !sameSite(writer.site, reply.site) ||
          !complete(reply.patch, writer.site) ||
          !Number.isFinite(reply.elapsed) ||
          reply.elapsed < 0
        )
          return fail()
        mesh = reply.patch
        counters.lastBuildMs = reply.elapsed
        return
      case 'released':
        if (!mesh || reply.remainingBytes !== 0) return fail()
        counters.transferredBytes += patchBytes
        break
      case 'cancelled':
        if (writer === latest || mesh) return fail()
        break
      default:
        return fail()
    }
    clearTimeout(watchdog)
    if (writer === latest) {
      latest.finish('ready')
    } else {
      mesh = undefined
      counters.drained++
      counters.lastDrainMs = performance.now() - cancelAt!
      cancelAt = undefined
    }
    writer = undefined
    pump()
  }

  function revoke() {
    const old = latest
    if (!old) return
    latest = undefined
    counters.cancelled++
    old.finish('cancelled')
    if (writer === old) {
      cancelAt = performance.now()
      send({ type: 'cancel', id: old.id })
    } else if (!writer) mesh = undefined
  }

  function request(input: ContactSite) {
    if (disposed || suspended) throw Error('Contact preparation unavailable')
    const site = snapshot(input)
    if (site.generation < generation) throw RangeError('Stale generation')
    generation = site.generation
    revoke()
    const id = ++serial
    const done = new Promise<Status>((finish) => {
      latest = { id, site, finish }
    })
    pump()
    return {
      done,
      cancel() {
        if (latest?.id === id) revoke()
      },
      take(current: ContactSite): Patch | null {
        if (latest?.id !== id) return null
        // A mismatch invalidates even a pending ticket. Switching the
        // inputs back later must never resurrect a superseded result.
        if (!sameSite(site, current)) {
          revoke()
          return null
        }
        if (writer || !mesh) return null
        const result = mesh
        mesh = undefined
        latest = undefined
        counters.taken++
        return result
      },
    }
  }

  return {
    request,
    suspend(value: boolean) {
      suspended = value
      if (value) revoke()
    },
    stats() {
      return {
        ...counters,
        suspended,
        disposed,
        running: !!writer,
        queued: !!writer && !!latest && latest !== writer,
        ready: !!mesh && !writer,
        reservedBytes: writer || mesh ? patchBytes : 0,
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      revoke()
      stop()
    },
  }
}
