import { Group, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three/webgpu'
import { afterEach, expect, test, vi } from 'vitest'
import type { Body } from '../../src/core/contracts'
import { createBackdrop } from '../../src/flight/warm'
import { sample } from '../../src/render/precision/route'
import { createViewport } from '../../src/render/viewport'

afterEach(() => {
  vi.restoreAllMocks()
})

function paused() {
  const { session, pose } = sample(400000)
  const away = {
    ...pose,
    attitude: new Quaternion()
      .copy(pose.attitude)
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI)),
  }
  const release = vi.fn()
  const view = createViewport(new Scene(), new PerspectiveCamera(), (body: Body) => ({
    root: new Group(),
    stats: () => ({ status: 'ready' }),
    update() {},
    dispose: () => release(body.id),
  }))
  const backdrop = createBackdrop()
  const clock = vi.spyOn(performance, 'now')
  function draw(now: number, rear = true) {
    clock.mockReturnValue(now)
    const camera = rear ? away : pose
    if (backdrop.skip(session, true, view.retentionDue(), camera)) return false
    return view.update(session, camera, 540)
  }
  expect(draw(0, false)).toBe(true)
  expect(draw(100)).toBe(true)
  expect(view.stats()).toMatchObject({ earthDetail: 'full', retainedDetails: 2, details: 0 })
  return { draw, view, release }
}

test('paused flight retires hidden full worlds once, then stays idle', () => {
  const { draw, view, release } = paused()
  try {
    expect(draw(5099)).toBe(false)
    expect(release).not.toHaveBeenCalled()
    expect(draw(5100)).toBe(true)
    expect(view.stats()).toMatchObject({ earthDetail: 'none', retainedDetails: 0, evictions: 2 })
    expect(draw(30000)).toBe(false)
    expect(release).toHaveBeenCalledTimes(2)
  } finally {
    view.dispose()
  }
})

test('returning on the deadline cancels retirement and disposal cancels the next wake', () => {
  const { draw, view, release } = paused()
  try {
    expect(draw(5100, false)).toBe(true)
    expect(draw(9000, false)).toBe(false)
    expect(release).not.toHaveBeenCalled()
    expect(draw(9200)).toBe(true)
    expect(draw(14199)).toBe(false)
  } finally {
    view.dispose()
  }
  vi.spyOn(performance, 'now').mockReturnValue(20000)
  expect(view.retentionDue()).toBe(false)
  expect(release).toHaveBeenCalledTimes(2)
})
