import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createGate, shortestPress } from './takeover'

const helm = { who: 'rate', watch: 0 }
/** How long ago the current frame started, in ms. */
let slow = 0
beforeEach(() => {
  vi.useFakeTimers()
  Object.assign(helm, { who: 'rate', watch: 0 })
  slow = 0
  vi.stubGlobal('document', {
    timeline: {
      get currentTime() {
        return performance.now() - slow
      },
    },
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('makes a press outlast a tap only while someone else flies', () => {
  const gate = createGate(() => helm)
  expect(gate.begin()).toBe(true)
  vi.advanceTimersByTime(shortestPress - 1)
  expect(gate.check()).toBe('waiting')
  vi.advanceTimersByTime(1)
  expect(gate.check()).toBe('free')
  // Once free, a hold stays free under any later computer.
  helm.watch++
  expect(gate.check()).toBe('free')
  helm.who = ''
  expect(gate.begin()).toBe(false)
  expect(gate.check()).toBe('free')
})

it('counts to the start of the frame, not to the end of a slow one', () => {
  const gate = createGate(() => helm)
  gate.begin()
  slow = 200
  vi.advanceTimersByTime(250)
  expect(gate.check()).toBe('waiting')
})

it('drops a press meant for another computer, and starts afresh on the next', () => {
  const gate = createGate(() => helm)
  gate.begin()
  helm.who = 'approach'
  helm.watch++
  vi.advanceTimersByTime(500)
  expect(gate.check()).toBe('stale')
  expect(gate.check()).toBe('stale')
  gate.end()
  gate.begin()
  expect(gate.check()).toBe('waiting')
})

it('keeps a press when one computer hands over to another by itself', () => {
  const gate = createGate(() => helm)
  gate.begin()
  helm.who = 'approach'
  vi.advanceTimersByTime(50)
  expect(gate.check()).toBe('waiting')
  vi.advanceTimersByTime(50)
  expect(gate.check()).toBe('free')
})

it('is free at once when steering leaves nobody flying', () => {
  const gate = createGate(() => helm)
  gate.begin()
  helm.who = ''
  expect(gate.check()).toBe('free')
})
