import { stallLimit } from '../../../src/core/stall'
import type { Live, Publication } from '../flying-return'
import { same } from '../earth-support/rig'
import { prefix } from './prefix'
import { forecastLimit } from './size'
import type { Request, Answer, Failure } from './route'

export type Program = Readonly<{ url: string; size: number; sha: string }>
type Read = (
  stream: ReadableStream<Uint8Array>,
  size: number,
  progress?: () => void,
) => Promise<Uint8Array>
let serial = 0

export function decision(reply: Answer | Failure, source: Publication, id: number) {
  if (reply?.failure !== undefined) throw Error(reply.failure)
  if (
    !reply ||
    reply.id !== id ||
    !same(reply.first, source) ||
    !Number.isSafeInteger(reply.tick) ||
    reply.tick <= source.ticks ||
    reply.tick > source.ticks + 60000 ||
    !Number.isFinite(reply.time) ||
    reply.time <= source.time ||
    !Number.isFinite(reply.fuel) ||
    !(reply.fuel >= 0 && reply.fuel < source.ship.fuel) ||
    !Number.isFinite(reply.clearance) ||
    typeof reply.notice !== 'string'
  )
    throw Error('Unverified approach')
  if (reply.phase === 'refused') return false
  if (
    reply.phase !== 'gate' ||
    reply.clearance < 16 ||
    reply.clearance > 16.02 ||
    !same(reply.choices, ['brake', 'approach', 'descend', 'lower'])
  )
    throw Error('Unexpected approach')
  return true
}

async function program(spec: Program, read: Read, signal: AbortSignal, progress: () => void) {
  if (!Number.isSafeInteger(spec.size) || spec.size <= 0 || spec.size > forecastLimit)
    throw Error('Invalid forecast size')
  const response = await fetch(spec.url, { signal, redirect: 'error', credentials: 'omit' })
  if (!response.ok || !response.body) throw Error('Forecast unavailable')
  progress()
  const code = await read(response.body, spec.size, progress)
  signal.throwIfAborted()
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', code.slice()))
  if (Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('') !== spec.sha)
    throw Error('Forecast mismatch')
  signal.throwIfAborted()
  return new Blob([code.slice()], { type: 'text/javascript' })
}

function solve(script: Blob, job: Request, signal: AbortSignal) {
  return new Promise<boolean>((resolve, reject) => {
    const url = URL.createObjectURL(script)
    let w: Worker | undefined
    let closed = false
    const finish = (result: () => void) => {
      if (closed) return
      closed = true
      signal.removeEventListener('abort', stop)
      if (w) {
        w.onmessage = w.onmessageerror = w.onerror = null
        w.terminate()
        w = undefined
      }
      URL.revokeObjectURL(url)
      result()
    }
    const stop = () => finish(() => reject(Error('Approach unavailable')))
    try {
      signal.throwIfAborted()
      w = new Worker(url, { type: 'module', name: 'earth-entry-forecast' })
      signal.addEventListener('abort', stop, { once: true })
      w.onmessageerror = stop
      w.onerror = stop
      w.onmessage = ({ data }) => {
        if (closed) return
        try {
          signal.throwIfAborted()
          const safe = decision(data, job.opening, job.id)
          finish(() => resolve(safe))
        } catch (error) {
          finish(() => reject(error))
        }
      }
      w.postMessage(job)
    } catch (error) {
      finish(() => reject(error))
    }
  })
}

// The sole result is permission to continue checking, never to claim.
// The live C4206 owner still has to issue its own single-use ticket.
export async function evaluate(
  live: Live,
  opening: Publication,
  mask: Uint8Array,
  signal: AbortSignal,
  spec: Program,
  read: Read,
) {
  // The calculation gets the whole limit after the last byte arrives.
  const limit = stallLimit(20000)
  const job = AbortSignal.any([signal, limit.signal])
  try {
    job.throwIfAborted()
    const inputs = prefix(live, opening)
    const script = await program(spec, read, job, limit.touch).catch((error: unknown) => {
      throw limit.reason(error)
    })
    const safe = await solve(script, { id: ++serial, opening, inputs, mask }, job)
    job.throwIfAborted()
    const current = prefix(live, opening)
    if (current.length !== inputs.length || !current.every((v, i) => v === inputs[i]))
      throw Error('Orbit changed')
    return safe
  } finally {
    limit.clear()
  }
}
