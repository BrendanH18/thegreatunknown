import { createHash } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ConnectionError } from '../src/core/stall'
import type { Live } from '../tools/flight/flying-return'
import type { Publication } from '../tools/flight/flying-return/owner'
import { decision, evaluate } from '../tools/flight/return-forecast/check'

// The flight owner's recorded inputs have their own tests.
vi.mock('../tools/flight/return-forecast/prefix', () => ({ prefix: () => new Float64Array() }))

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('reports why a forecast failed instead of calling its answer unverified', () => {
  const source = {} as Publication
  expect(() => decision({ failure: 'Error: Command refused' }, source, 1)).toThrow(
    'Command refused',
  )
  expect(() => decision(undefined as never, source, 1)).toThrow('Unverified approach')
})

const code = new Uint8Array(80).fill(32)
const program = {
  url: '/assets/forecast.js',
  size: code.length,
  sha: createHash('sha256').update(code).digest('hex'),
}

async function read(stream: ReadableStream<Uint8Array>, size: number, progress?: () => void) {
  const out = new Uint8Array(size)
  let offset = 0
  for await (const part of stream) {
    out.set(part, offset)
    offset += part.length
    progress?.()
  }
  return out
}

// Send eight parts, one every ten seconds, and stop after `parts` of them.
function serve(parts: number) {
  vi.stubGlobal('fetch', async (_: string, { signal }: { signal: AbortSignal }) => {
    let timer: ReturnType<typeof setInterval>
    let sent = 0
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        timer = setInterval(() => {
          controller.enqueue(code.slice(sent * 10, ++sent * 10))
          if (sent === parts) clearInterval(timer)
          if (sent === 8) controller.close()
        }, 10_000)
        signal.addEventListener('abort', () => {
          clearInterval(timer)
          if (sent < 8) controller.error(signal.reason)
        })
      },
    })
    return new Response(body)
  })
}

it('waits for a slow forecast, then allows the calculation its whole limit', async () => {
  serve(8)
  const opening = { ticks: 1, time: 1, ship: { fuel: 2 } } as Publication
  const started = vi.fn()
  vi.stubGlobal(
    'Worker',
    class {
      onmessage?: (event: { data: unknown }) => void
      terminate() {}
      postMessage({ id }: { id: number }) {
        started()
        const reply = {
          id,
          first: opening,
          tick: 2,
          time: 2,
          fuel: 1,
          clearance: 16.01,
          notice: '',
          phase: 'gate',
          choices: ['brake', 'approach', 'descend', 'lower'],
        }
        setTimeout(() => this.onmessage?.({ data: reply }), 19_000)
      }
    },
  )
  const signal = new AbortController().signal
  const safe = evaluate({} as Live, opening, new Uint8Array(), signal, program, read)
  await vi.advanceTimersByTimeAsync(79_000)
  expect(started).not.toHaveBeenCalled()
  // Hashing finishes outside the fake clock.
  await vi.advanceTimersByTimeAsync(1000)
  await vi.waitFor(() => expect(started).toHaveBeenCalledOnce())
  await vi.advanceTimersByTimeAsync(19_000)
  await expect(safe).resolves.toBe(true)
  expect(vi.getTimerCount()).toBe(0)
})

it('reports a stalled forecast download as a connection problem', async () => {
  serve(4)
  const outcome = vi.fn()
  const signal = new AbortController().signal
  void evaluate({} as Live, {} as Publication, new Uint8Array(), signal, program, read).catch(
    outcome,
  )
  await vi.advanceTimersByTimeAsync(59_000)
  expect(outcome).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1000)
  expect(outcome).toHaveBeenCalledExactlyOnceWith(expect.any(ConnectionError))
  expect(vi.getTimerCount()).toBe(0)
})
