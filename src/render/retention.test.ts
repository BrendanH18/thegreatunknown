import { Group, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three/webgpu'
import { afterEach, expect, test, vi } from 'vitest'
import type { Body, Session } from '../core/contracts'
import { createBackdrop } from '../flight/warm'
import { sample } from './precision/route'
import { createReservations } from './reservations'
import { createViewport } from './viewport'

afterEach(() => {
  vi.restoreAllMocks()
})

// Real reservations, visibility and release. The ready world is only a
// lifecycle double so the test can step the retention deadline precisely.
function fixture() {
  const ledger = createReservations()
  function reserve() {
    const result = ledger.reserve('low')
    if (!result.ok) throw Error(result.reason)
    result.ticket.bind()
    return result.ticket
  }
  const previous = reserve()
  previous.presented(true)
  expect(previous.adopt().ok).toBe(true)
  const ticket = reserve()
  const released = vi.fn()
  const factory = (body: Body) => ({
    root: new Group(),
    update() {},
    dispose: () => released(body.id),
    stats: () => ({ status: 'ready' }),
  })
  const { session } = sample(400000)
  const earth = session.flight.primary
  const frame: Session = {
    ...session,
    view: 'chase',
    settings: { ...session.settings, preset: 'low' },
    flight: {
      ...session.flight,
      ship: { ...session.flight.ship, frameId: earth.frame.id },
      sources: session.flight.sources.slice(0, 2),
    },
  }
  const view = createViewport(
    new Scene(),
    new PerspectiveCamera(),
    factory,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    ticket,
  )
  const pose = {
    frame: earth.frame,
    attitude: new Quaternion(),
    position: new Vector3(0, 0, -4e8),
    fov: 51,
  }
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
  const backdrop = createBackdrop()
  let draws = 0
  function paint(ms: number, changed = false, height = 540) {
    clock.mockReturnValue(ms)
    if (backdrop.skip(frame, true, changed || view.retentionDue(), pose)) return false
    view.update(frame, pose, height)
    draws++
    return true
  }
  paint(0)
  expect(view.retainsPreview()).toBe(true)
  expect(view.ready('earth')).toBe(true)
  ticket.presented(view.ready('earth'))
  expect(ticket.adopt().ok).toBe(true)
  async function close() {
    view.dispose()
    expect(view.retentionDue()).toBe(false)
    for (const owner of [previous, ticket]) {
      owner.retire(Promise.resolve())
      await owner.done
    }
    expect(ledger.stats()).toMatchObject({ devices: 0, measured: { total: 0 } })
  }
  return { view, pose, paint, clock, close, released, count: () => draws }
}

test.each(['rearward', 'point'])('one due draw for %s preview, then idle', async (kind) => {
  const { view, pose, paint, clock, close, released, count } = fixture()
  const height = kind === 'point' ? 64 : 540
  if (kind === 'point') pose.position.z = 4e8
  const start = 18000.125
  expect(paint(start, true, height)).toBe(true)
  for (let i = 1; i < 5000; i += 8) expect(paint(start + i, false, height)).toBe(false)
  expect(paint(start + 4999.99, false, height)).toBe(false)
  expect(view.retainsPreview()).toBe(true)
  clock.mockReturnValue(start + 5000)
  expect(view.retentionDue()).toBe(true)
  expect(view.retentionDue()).toBe(true)
  expect(released).not.toHaveBeenCalled()
  expect(paint(start + 5000, false, height)).toBe(true)
  expect(view.stats()).toMatchObject({ evictions: 1, earthDetail: 'none' })
  expect(released).toHaveBeenCalledExactlyOnceWith('earth')
  for (let i = 0; i < 600; i++) expect(paint(start + 5000 + 16 * i, false, height)).toBe(false)
  expect(count()).toBe(3)
  await close()
})

test('reappearance resets the original deadline, including a turn on the due frame', async () => {
  const { pose, paint, view, released, close } = fixture()
  paint(1, true)
  pose.position.z = 4e8
  paint(5000, true)
  expect(paint(5001)).toBe(false)
  pose.position.z = -4e8
  paint(5002, true)
  expect(paint(10001)).toBe(false)
  pose.position.z = 4e8
  expect(paint(10002)).toBe(true)
  expect(view.retainsPreview()).toBe(true)
  expect(paint(30000)).toBe(false)
  expect(released).not.toHaveBeenCalled()
  await close()
  expect(released).toHaveBeenCalledExactlyOnceWith('earth')
})

test('disposing an overdue owner leaves no stale wake for a fresh viewport', async () => {
  const old = fixture()
  old.paint(10, true)
  old.clock.mockReturnValue(6000)
  expect(old.view.retentionDue()).toBe(true)
  await old.close()
  const next = fixture()
  next.paint(7000, true)
  expect(next.paint(11999)).toBe(false)
  expect(old.view.retentionDue()).toBe(false)
  expect(next.paint(12000)).toBe(true)
  await next.close()
})
