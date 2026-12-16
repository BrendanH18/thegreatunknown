import { expect, test, vi } from 'vitest'
import type * as Three from 'three/webgpu'
import { Group } from 'three/webgpu'
import { createRenderer, retentionDue } from './index'
import { createReservations } from './reservations'

// Isolate the renderer-to-viewport association. The retained signal is
// deliberately stuck high even after disposal. It must stop being read.
const events = vi.hoisted(() => ({
  probes: [] as (() => boolean)[],
  devices: [] as { onError(): void }[],
}))
vi.mock('./viewport', () => ({
  createViewport() {
    const retentionDue = vi.fn(() => true)
    events.probes.push(retentionDue)
    return { retentionDue, dispose() {} }
  },
}))
vi.mock('./uploads/earth', () => ({
  earthStream: () => ({ settled: Promise.resolve() }),
}))
vi.mock('./targets', () => ({
  limits: () => ({ halfFloat: true }),
  createTargets: () => ({ dispose() {} }),
}))
vi.mock('three/webgpu', async (load) => {
  const three = await load<typeof Three>()
  return {
    ...three,
    WebGPURenderer: class {
      constructor() {
        events.devices.push(this)
      }
      onError() {}
      shadowMap = {}
      backend = {
        device: { lost: new Promise(() => {}), queue: { onSubmittedWorkDone: async () => {} } },
      }
      coordinateSystem = three.WebGPUCoordinateSystem
      setClearColor() {}
      async init() {}
      async dispose() {}
    },
  }
})

test('only the writable live renderer can ask its own viewport for a paused draw', async () => {
  const ledger = createReservations()
  async function open() {
    const result = ledger.reserve('low')
    if (!result.ok) throw Error(result.reason)
    const ticket = result.ticket
    const gpu = await createRenderer(
      { width: 1, height: 1 } as HTMLCanvasElement,
      () => ({ root: new Group(), stats: () => ({}), dispose() {}, update() {} }),
      undefined,
      undefined,
      {
        decode: () => Promise.reject(Error('Unexpected decode')),
        dispose() {},
        stats: () => ({}),
      },
      undefined,
      ticket,
    )
    ticket.presented(true)
    expect(ticket.adopt().ok).toBe(true)
    return { gpu, ticket }
  }
  const a = await open()
  expect(retentionDue(a.gpu)).toBe(true)
  const b = await open()
  expect(retentionDue(a.gpu)).toBe(false)
  expect(retentionDue(b.gpu)).toBe(true)
  a.gpu.dispose()
  await a.ticket.done
  expect(b.ticket.promote().ok).toBe(true)
  expect(retentionDue(a.gpu)).toBe(false)
  expect(retentionDue(b.gpu)).toBe(true)
  events.devices[1]!.onError()
  expect(retentionDue(b.gpu)).toBe(false)
  await b.ticket.done
  expect(retentionDue(b.gpu)).toBe(false)
  expect(events.probes[0]).toHaveBeenCalledOnce()
  expect(events.probes[1]).toHaveBeenCalledTimes(2)
  expect(ledger.stats()).toMatchObject({ devices: 0, measured: { total: 0 } })
})
