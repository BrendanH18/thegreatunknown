import { afterEach, expect, it, vi } from 'vitest'
import { createLoop } from './index'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function fixture() {
  const step = vi.fn<(seconds: number) => void>()
  const render = vi.fn<(alpha: number, elapsed: number) => void>()
  return { loop: createLoop({ step, render }), step, render }
}

function browser() {
  const page = Object.assign(new EventTarget(), { hidden: false })
  const remove = vi.spyOn(page, 'removeEventListener')
  const pending = new Map<number, FrameRequestCallback>()
  let id = 0
  vi.stubGlobal('document', page)
  vi.stubGlobal('cancelAnimationFrame', (key: number) => pending.delete(key))
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
    pending.set(id, frame)
    return id++
  })
  return {
    pending,
    remove,
    visibility(hidden: boolean) {
      page.hidden = hidden
      page.dispatchEvent(new Event('visibilitychange'))
    },
    fire(ms: number) {
      expect(pending.size).toBe(1)
      const [key, frame] = pending.entries().next().value!
      pending.delete(key)
      frame(ms)
      return frame
    },
  }
}

it('reports full wall delta, drops excess whole ticks and keeps the fractional remainder', () => {
  const { loop, step, render } = fixture()
  const stats = loop.stats()
  loop.tick(300)
  expect(render).toHaveBeenCalledWith(0, 0)
  loop.tick(1325)
  expect(step).toHaveBeenCalledTimes(8)
  expect(step.mock.calls.every(([seconds]) => seconds === 1 / 60)).toBe(true)
  expect(render).toHaveBeenLastCalledWith(0.5, 1.025)
  expect(stats).toMatchObject({ steps: 8, droppedSeconds: 53 / 60, alpha: 0.5 })
  loop.tick(1325)
  expect(render).toHaveBeenLastCalledWith(0.5, 0)
  loop.tick(1350)
  expect(step).toHaveBeenCalledTimes(10)
  expect(render).toHaveBeenLastCalledWith(0, 0.025)
  loop.tick(2350)
  expect(loop.stats()).toBe(stats)
  expect(stats.droppedSeconds).toBe(105 / 60)
})

it('tracks exact boundaries for an hour at 144 Hz with a nonzero baseline', () => {
  let steps = 0
  let maxError = 0
  let frame = 0
  let renders = 0
  const loop = createLoop({
    step: () => steps++,
    render(alpha) {
      renders++
      if (alpha < 0 || alpha >= 1) throw new Error('Invalid interpolation fraction')
      maxError = Math.max(maxError, Math.abs(steps + alpha - (frame * 5) / 12))
      if (frame % 12 === 0 && alpha !== 0) throw new Error('Missed tick boundary')
    },
  })
  for (; frame <= 3600 * 144; frame++) loop.tick(8_000_000.125 + (frame * 1000) / 144)
  expect(steps).toBe(216000)
  expect(renders).toBe(3600 * 144 + 1)
  expect(maxError).toBeLessThan(1e-9)
})

it('rejects invalid input without changing the baseline or consuming time', () => {
  const { loop, step } = fixture()
  loop.tick(200)
  for (const ms of [NaN, Infinity, -Infinity, 199, Number.MAX_VALUE]) {
    expect(() => loop.tick(ms)).toThrow(RangeError)
  }
  loop.tick(250)
  expect(step).toHaveBeenCalledTimes(3)
})

it('starts once, cancels request zero and ignores stale callbacks across restarts', () => {
  const { pending, fire, remove } = browser()
  const { loop, render } = fixture()
  loop.start()
  loop.start()
  const stale = pending.get(0)!
  loop.stop()
  loop.stop()
  expect(pending.size).toBe(0)
  loop.start()
  stale(500)
  fire(1000)
  expect(render.mock.calls).toEqual([[0, 0]])
  loop.dispose()
  loop.dispose()
  expect(remove).toHaveBeenCalledTimes(2)
  loop.start()
  loop.tick(2000)
  expect(render).toHaveBeenCalledTimes(1)
  expect(pending.size).toBe(0)
})

it('does no hidden work and resets both backlog and elapsed time on resume', () => {
  const { visibility, pending, fire } = browser()
  const { loop, step, render } = fixture()
  visibility(true)
  loop.start()
  expect(pending.size).toBe(0)
  visibility(false)
  fire(0)
  fire(10)
  visibility(true)
  expect(pending.size).toBe(0)
  loop.tick(5000)
  expect(render).toHaveBeenCalledTimes(2)
  visibility(false)
  fire(6000)
  expect(render).toHaveBeenLastCalledWith(0, 0)
  fire(6010)
  expect(step).not.toHaveBeenCalled()
  expect(loop.stats().droppedSeconds).toBe(0)
  loop.dispose()
})

it('abandons an interrupted batch and schedules exactly one new run', () => {
  const { fire } = browser()
  const { loop, step, render } = fixture()
  step.mockImplementationOnce(() => {
    loop.stop()
    loop.start()
  })
  loop.start()
  fire(0)
  fire(200)
  expect(step).toHaveBeenCalledTimes(1)
  expect(render).toHaveBeenCalledTimes(1)
  fire(300)
  expect(render).toHaveBeenCalledTimes(2)
  expect(render).toHaveBeenLastCalledWith(0, 0)
  render.mockImplementationOnce(loop.dispose)
  fire(350)
  expect(loop.stats().running).toBe(false)
})

it.each(['step', 'render'] as const)('stops on %s failure and can be restarted', (key) => {
  const { fire, pending, remove } = browser()
  const callbacks = fixture()
  const { loop, render } = callbacks
  loop.start()
  fire(0)
  const failure = new Error('integration failed')
  callbacks[key].mockImplementationOnce(() => {
    throw failure
  })
  expect(() => fire(100)).toThrow(failure)
  expect(pending.size).toBe(0)
  expect(remove).toHaveBeenCalledOnce()
  expect(loop.stats().running).toBe(false)
  render.mockClear()
  loop.start()
  fire(1500)
  expect(render).toHaveBeenCalledExactlyOnceWith(0, 0)
  loop.dispose()
})

it('rejects recursive injection and allows manual recovery', () => {
  const { loop, render } = fixture()
  render.mockImplementationOnce(() => loop.tick(50))
  expect(() => loop.tick(10)).toThrow('Recursive tick')
  render.mockClear()
  loop.tick(100)
  expect(render).toHaveBeenCalledExactlyOnceWith(0, 0)
})

it('unhooks on scheduling errors or invalid animation timestamps', () => {
  const { fire, pending, remove } = browser()
  const { loop } = fixture()
  const request = requestAnimationFrame
  vi.stubGlobal('requestAnimationFrame', () => {
    throw new Error('Frame request failed')
  })
  expect(() => loop.start()).toThrow('Frame request failed')
  expect(loop.stats().running).toBe(false)
  vi.stubGlobal('requestAnimationFrame', request)
  loop.start()
  fire(300)
  expect(() => fire(200)).toThrow(RangeError)
  expect(remove).toHaveBeenCalledTimes(2)
  expect(pending.size).toBe(0)
  expect(loop.stats().running).toBe(false)
})

function slowDisplay() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  const b = browser()
  const timeline = { currentTime: 0 }
  Object.assign(document, { timeline })
  const step = vi.fn<(dt: number) => void>()
  const render = vi.fn<(alpha: number, elapsed: number) => void>()
  const betweenFrames = vi.fn<(alpha: number, elapsed: number) => void>()
  const loop = createLoop({ step, render, betweenFrames })
  loop.start()
  function frame(ms: number) {
    timeline.currentTime = ms
    b.fire(ms)
  }
  return { ...b, loop, step, render, betweenFrames, frame }
}

it('keeps 60 Hz through a compositor delay without submitting extra frames', () => {
  const { loop, step, render, betweenFrames, frame } = slowDisplay()
  frame(0)
  vi.advanceTimersByTime(49)
  expect(betweenFrames).not.toHaveBeenCalled()
  vi.advanceTimersByTime(951)
  expect(step.mock.calls.length).toBeGreaterThanOrEqual(59)
  expect(render).toHaveBeenCalledOnce()
  frame(1000)
  expect(step).toHaveBeenCalledTimes(60)
  expect(step.mock.calls.every(([dt]) => dt === 1 / 60)).toBe(true)
  expect(render).toHaveBeenCalledTimes(2)
  const elapsed = [...render.mock.calls, ...betweenFrames.mock.calls].reduce(
    (sum, [, seconds]) => sum + seconds,
    0,
  )
  expect(elapsed).toBeCloseTo(1, 12)
  expect(loop.stats().droppedSeconds).toBe(0)
  loop.dispose()
  expect(vi.getTimerCount()).toBe(0)
})

it('stops unseen flight during a hang and limits catch-up on recovery', () => {
  const { loop, step, render, frame } = slowDisplay()
  frame(0)
  vi.advanceTimersByTime(1000)
  const seen = step.mock.calls.length
  expect(seen).toBe(59)
  vi.advanceTimersByTime(59000)
  expect(step).toHaveBeenCalledTimes(seen)
  expect(render).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
  frame(60000)
  expect(step).toHaveBeenCalledTimes(seen + 8)
  expect(loop.stats().droppedSeconds).toBe((3600 - seen - 8) / 60)
  vi.advanceTimersByTime(50)
  expect(step).toHaveBeenCalledTimes(seen + 11)
  loop.dispose()
})

it.each([true, false])('keeps time across a late animation with timeline match %s', (match) => {
  const { loop, step, render, betweenFrames, frame, fire } = slowDisplay()
  frame(0)
  vi.advanceTimersByTime(50)
  render.mockClear()
  if (match) frame(48)
  else fire(48)
  expect(betweenFrames).toHaveBeenCalledExactlyOnceWith(0, 0.05)
  expect(render).toHaveBeenCalledExactlyOnceWith(0, 0)
  expect(step).toHaveBeenCalledTimes(3)
  vi.advanceTimersByTime(17)
  frame(67)
  expect(step).toHaveBeenCalledTimes(4)
  expect(() => frame(66)).toThrow(RangeError)
  expect(loop.stats().running).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
})

it('leaves regular frames and independently paced clocks in control of their own time', () => {
  const { loop, step, render, betweenFrames, frame, fire } = slowDisplay()
  for (let i = 0; i <= 50; i++) {
    if (i) vi.advanceTimersByTime(20)
    frame(i * 20)
  }
  expect(render).toHaveBeenCalledTimes(51)
  expect(step).toHaveBeenCalledTimes(60)
  loop.stop()
  loop.start()
  fire(0)
  vi.advanceTimersByTime(2000)
  fire(0)
  expect(betweenFrames).not.toHaveBeenCalled()
  expect(step).toHaveBeenCalledTimes(60)
  expect(vi.getTimerCount()).toBe(0)
  loop.dispose()
})

it('cancels the timer on hide, restart and errors during an interim update', () => {
  const { loop, step, pending, betweenFrames, frame, visibility } = slowDisplay()
  frame(0)
  vi.advanceTimersByTime(35)
  visibility(true)
  vi.advanceTimersByTime(1000)
  expect(step).not.toHaveBeenCalled()
  visibility(false)
  frame(1035)
  betweenFrames.mockImplementationOnce(() => {
    loop.stop()
    loop.start()
  })
  vi.advanceTimersByTime(50)
  expect(pending.size).toBe(1)
  expect(vi.getTimerCount()).toBe(0)
  frame(1085)
  betweenFrames.mockImplementationOnce(() => {
    throw Error('interrupted')
  })
  expect(() => vi.advanceTimersByTime(50)).toThrow('interrupted')
  expect(loop.stats().running).toBe(false)
  expect(pending.size).toBe(0)
  expect(vi.getTimerCount()).toBe(0)
})
