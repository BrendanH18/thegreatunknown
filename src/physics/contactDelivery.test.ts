import { afterEach, expect, test, vi } from 'vitest'
import type { Command, Reply } from '../core/contactWorkerProtocol'
import { createLocalPose } from '../core/localPose'
import { createPilot, createShip } from '../ship'
import { openContact, prepareContact } from './contactDelivery'
import { lunarSite } from './handover'
import { createSurfaceSession } from './surfaceSession'

const { moon, patch } = lunarSite()
const zero = { x: 0, y: 0, z: 0 }
class Writer {
  static last: Writer
  build!: Extract<Command, { type: 'build' }>
  onmessage?: (event: { data: Reply }) => void
  onerror?: (event: Event) => void
  terminate = vi.fn()
  postMessage(command: Command) {
    if (command.type === 'build') {
      Writer.last = this
      this.build = command
    }
  }
  mesh(edit?: (value: typeof patch) => void) {
    const { id, site } = this.build
    const value = structuredClone(patch)
    edit?.(value)
    this.onmessage?.({ data: { type: 'mesh', id, site, patch: value, elapsed: 10 } })
  }
  release() {
    this.onmessage?.({ data: { type: 'released', id: this.build.id, remainingBytes: 0 } })
  }
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function fixture() {
  vi.stubGlobal('Worker', Writer)
  const time = 21095266.7
  const pose = createLocalPose(
    moon,
    { id: moon.id, position: zero, velocity: zero, parent: null },
    0,
    patch.up,
    patch.height,
    time,
  )
  const ship = createShip('moon', { position: zero, velocity: zero })
  pose.toInertial(
    {
      position: { ...zero, z: 38.21 },
      velocity: { ...zero, z: -5 },
      angularVelocity: zero,
      attitude: { ...zero, x: 1, w: 0 },
    },
    ship,
  )
  ship.fuel = 2400
  const pilot = createPilot()
  pilot.refresh(ship, 0)
  pilot.dispose()
  const owner = { ship, time, generation: 3, engineLevel: 0 }
  const expected = { ...structuredClone(owner), owner, site: { ...pose.origin.position } }
  const stop = new AbortController()
  return { owner, expected, stop, signal: stop.signal }
}

test('hold through transfer, admit once and abort through a pending C904 split', async () => {
  const { owner, expected, stop, signal } = fixture()
  const before = structuredClone(owner)
  const ticket = prepareContact(owner, expected, signal)
  const pending = openContact(owner, { ...expected }, signal)
  await expect(openContact(owner, expected, signal)).rejects.toThrow(/pending/)
  expect(() => createSurfaceSession(owner, expected)).toThrow(/Pending/)
  expect(() => createSurfaceSession(owner, expected, { ...ticket })).toThrow(/Unknown/)
  const alias = { ...owner }
  expect(() => createSurfaceSession(alias, { ...expected, owner: alias })).toThrow(/Pending/)
  Writer.last.mesh()
  await Promise.resolve()
  expect(ticket.stats().state).toBe('building')
  expect(owner).toEqual(before)
  Writer.last.release()
  const session = await pending
  expect(ticket.stats()).toMatchObject({ state: 'taken', disposed: true, reservedBytes: 0 })
  expect(() => createSurfaceSession(owner, expected, ticket)).toThrow(/Unknown/)
  expect(session.stats()).toMatchObject({ ticks: 0, spentKg: 0 })
  const tick = session.advance(0.1)
  expect(session.stats().pending).toBe(true)
  stop.abort()
  await expect(tick).rejects.toThrow(/Disposed/)
  expect(session.stats()).toMatchObject({ disposed: true, ticks: 0, spentKg: 0 })
  expect(owner).toEqual(before)
})

test.each([
  'site',
  'level',
  'generation',
  'pose',
  'tank',
  'time',
  'snapshot',
  'ship',
  'alias',
  'frame',
])('invalidate %s even after preparation', async (change) => {
  const { owner, expected, signal } = fixture()
  const ticket = prepareContact(owner, expected, signal)
  Writer.last.mesh()
  Writer.last.release()
  expect(await ticket.done).toBe('ready')
  if (change === 'site') expected.site.x++
  if (change === 'level') expected.engineLevel = owner.engineLevel = 1
  if (change === 'generation') owner.generation++
  if (change === 'pose') owner.ship.velocity.z = expected.ship.velocity.z += 0.01
  if (change === 'tank') owner.ship.fuel--
  if (change === 'time') owner.time = expected.time += 1
  if (change === 'snapshot') expected.ship = structuredClone(expected.ship)
  if (change === 'ship') owner.ship = structuredClone(owner.ship)
  if (change === 'alias') expected.ship.attitude = owner.ship.attitude
  if (change === 'frame') owner.ship.frameId = expected.ship.frameId = 'earth'
  const before = structuredClone(owner)
  await expect(openContact(owner, expected, signal)).rejects.toThrow(/Stale/)
  expect(owner).toEqual(before)
  expect(ticket.stats()).toMatchObject({ state: 'cancelled', stagedBytes: 0, reservedBytes: 0 })
})

test.each([
  'missing',
  'worker',
  'mesh',
  'height',
  'basis',
  'vertex',
  'index',
  'mask',
  'seed',
  'timeout',
])('fail closed on %s', async (fault) => {
  const { owner, expected, signal } = fixture()
  const before = structuredClone(owner)
  if (fault === 'missing') vi.stubGlobal('Worker', undefined)
  if (fault === 'timeout') vi.useFakeTimers()
  const pending = openContact(owner, expected, signal)
  const w = Writer.last
  if (fault === 'worker') w.onerror?.(new Event('error'))
  else if (fault === 'timeout') vi.advanceTimersByTime(10001)
  else if (fault !== 'missing') {
    if (fault === 'seed') w.build.site = { ...w.build.site, seed: 1107 }
    w.mesh((p) => {
      if (fault === 'mesh') p.indices = new Uint32Array(1)
      if (fault === 'height') p.height += 1e-8
      if (fault === 'basis') p.north.x += 1e-12
      if (fault === 'vertex') new Uint32Array(p.vertices.buffer)[2]! ^= 1
      if (fault === 'index') p.indices[123]!++
      if (fault === 'mask') p.excluded[23] = 1
    })
    w.release()
  }
  await expect(pending).rejects.toThrow(/worker|Unverified/)
  expect(owner).toEqual(before)
  if (fault !== 'missing') expect(w.terminate).toHaveBeenCalledOnce()
  await expect(openContact(owner, expected, signal)).rejects.toThrow(/lease/)
})

test('cancel stale and superseded requests, even across digest and a new owner generation', async () => {
  const { owner, expected, stop, signal } = fixture()
  const next = () => {
    expected.generation = ++owner.generation
  }
  for (let i = 0; i < 6; i++) {
    const ticket = prepareContact(owner, expected, signal)
    const w = Writer.last
    w.mesh()
    w.release()
    await Promise.resolve()
    next()
    const replacement = prepareContact(owner, expected, signal)
    expect(await ticket.done).toBe('cancelled')
    expect(w.terminate).toHaveBeenCalledOnce()
    replacement.cancel()
    expect(await replacement.done).toBe('cancelled')
    next()
  }
  const ticket = prepareContact(owner, expected, signal)
  await expect(openContact(owner, expected, new AbortController().signal)).rejects.toThrow(
    /Different/,
  )
  stop.abort()
  expect(await ticket.done).toBe('cancelled')
  await expect(openContact(owner, expected, signal)).rejects.toThrow()
  expect(ticket.stats().reservedBytes).toBe(0)
})

test('reserve one approach and keep a failed replacement terminal', async () => {
  const { owner, expected, signal } = fixture()
  const other = fixture()
  const before = structuredClone(other.owner)
  const ticket = prepareContact(owner, expected, signal)
  await expect(openContact(other.owner, other.expected, other.signal)).rejects.toThrow(/capacity/)
  expect(other.owner).toEqual(before)
  owner.generation++
  expect(() => prepareContact(owner, expected, signal)).toThrow(/generation/)
  owner.generation--
  expect(await ticket.done).toBe('cancelled')
  await expect(openContact(owner, expected, signal)).rejects.toThrow(/lease/)
})

test('reject uncovered sweeps and wrong sites before first admission', async () => {
  for (const fault of ['fast', 'site']) {
    const { owner, expected, signal } = fixture()
    if (fault === 'fast') owner.ship.velocity.x = expected.ship.velocity.x = 200
    else expected.site.z++
    const before = structuredClone(owner)
    const pending = openContact(owner, expected, signal)
    Writer.last.mesh()
    Writer.last.release()
    await expect(pending).rejects.toThrow(fault === 'fast' ? /sweep/ : /site/)
    expect(owner).toEqual(before)
    expect(Writer.last.terminate).toHaveBeenCalledOnce()
  }
})

test('warm admission primes once at zero ticks and keeps the pending split revocable', async () => {
  const { prepareContact: warm } = await import('./contactWarmup')
  for (const state of ['released', 'cached']) {
    const { owner, expected, signal, stop } = fixture()
    const before = structuredClone(owner)
    const ticket = warm(owner, expected, signal)
    const opening = openContact(owner, expected, signal)
    Writer.last.mesh()
    Writer.last.release()
    const session = await opening
    expect(ticket.stats()).toMatchObject({
      state: 'taken',
      disposed: true,
      reservedBytes: 0,
      stagedBytes: 0,
      warmup: { state, constructing: false, initialized: true },
    })
    expect(session.stats()).toMatchObject({ ticks: 0, spentKg: 0, accepted: 0, throttle: 0 })
    expect(owner).toEqual(before)
    const pending = session.advance(0.1)
    expect(session.stats().pending).toBe(true)
    stop.abort()
    await expect(pending).rejects.toThrow(/Disposed/)
    expect(owner).toEqual(before)
  }
})
test('opt-in rejects superseded work, bad mesh and replacement after readiness', async () => {
  const { prepareContact: warm } = await import('./contactWarmup')
  const { owner, expected, signal } = fixture()
  const initial = warm(owner, expected, signal)
  const pending = openContact(owner, expected, signal)
  Writer.last.mesh()
  owner.generation = ++expected.generation
  const corrupt = warm(owner, expected, signal)
  await expect(pending).rejects.toThrow()
  expect(await initial.done).toBe('cancelled')
  Writer.last.mesh((p) => {
    p.vertices[1] = NaN
  })
  Writer.last.release()
  expect(await corrupt.done).toBe('failed')
  expect(corrupt.stats()).toMatchObject({ disposed: true, reservedBytes: 0, stagedBytes: 0 })
  owner.generation = ++expected.generation
  const retry = warm(owner, expected, signal)
  Writer.last.mesh()
  Writer.last.release()
  expect(await retry.done).toBe('ready')
  const claim = openContact(owner, expected, signal)
  owner.ship = structuredClone(owner.ship)
  await expect(claim).rejects.toThrow()
  expect(retry.stats()).toMatchObject({
    state: 'cancelled',
    disposed: true,
    reservedBytes: 0,
    stagedBytes: 0,
  })
})
