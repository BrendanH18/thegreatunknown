import { afterEach, expect, it, vi } from 'vitest'
import { createRandom } from '../core'
import type { Session } from '../core/contracts'
import { createAudio } from './index'
import { createMix } from './mix'

vi.mock('./mix', () => ({
  createMix: vi.fn(() => ({
    update: vi.fn(),
    mute: vi.fn(),
    cue: vi.fn(),
    dispose: vi.fn(),
    stats: () => ({}),
  })),
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function fixture(recovery?: 'gesture') {
  const doc = Object.assign(new EventTarget(), { hidden: false })
  const context = Object.assign(new EventTarget(), {
    state: 'suspended',
    resume: vi.fn(async () => {
      context.state = 'running'
    }),
    close: vi.fn(async () => {}),
  })
  vi.stubGlobal('navigator', { userActivation: { isActive: true } })
  vi.stubGlobal('document', doc)
  vi.stubGlobal(
    'AudioContext',
    class {
      constructor() {
        return context
      }
    },
  )
  const audio = createAudio(createRandom(309), recovery)
  const frame = () => audio.update({} as Session, 1 / 60)
  const graph = () => vi.mocked(createMix).mock.results.at(-1)!.value
  return { audio, doc, context, graph, frame }
}

it('keeps opt-in flight silent through a suspension and recovery between frames', async () => {
  const { audio, context, frame, graph } = fixture('gesture')
  await audio.unlock()
  frame()
  const first = graph()
  for (const state of ['suspended', 'running']) {
    context.state = state
    context.dispatchEvent(new Event('statechange'))
  }
  frame()
  audio.cue('jump')
  expect(audio.stats().state).toBe('interrupted')
  expect(first.dispose).toHaveBeenCalledOnce()
  expect(first.cue).not.toHaveBeenCalled()
  expect(createMix).toHaveBeenCalledOnce()
  await audio.unlock()
  frame()
  expect(audio.stats().state).toBe('running')
  expect(createMix).toHaveBeenCalledTimes(2)
  audio.dispose()
})

it('ignores late denial of an earlier gesture and disposes a single graph once', async () => {
  const { audio, context, graph, frame } = fixture()
  let deny!: (error: Error) => void
  context.resume.mockReturnValueOnce(
    new Promise<void>((_, reject) => {
      deny = reject
    }),
  )
  const first = audio.unlock()
  await audio.unlock()
  frame()
  deny(new Error('stale'))
  await first
  frame()
  expect(graph().update).toHaveBeenCalledTimes(2)
  expect(createMix).toHaveBeenCalledOnce()
  expect(context.close).not.toHaveBeenCalled()
  audio.dispose()
  audio.dispose()
  expect(graph().dispose).toHaveBeenCalledOnce()
  expect(context.close).toHaveBeenCalledOnce()
})

it('drops hidden cues and discards frozen graphs before automatic or gesture recovery', async () => {
  const { audio, context, doc, frame, graph } = fixture()
  await audio.unlock()
  frame()
  const first = graph()
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  frame()
  audio.cue('jump')
  expect(first.mute).toHaveBeenCalledOnce()
  expect(first.update).toHaveBeenCalledOnce()
  expect(first.cue).not.toHaveBeenCalled()
  context.state = 'interrupted'
  context.dispatchEvent(new Event('statechange'))
  expect(first.dispose).toHaveBeenCalledOnce()
  context.state = 'running'
  context.dispatchEvent(new Event('statechange'))
  frame()
  expect(createMix).toHaveBeenCalledOnce()
  doc.hidden = false
  frame()
  const second = graph()
  expect(second).not.toBe(first)
  context.state = 'suspended'
  await audio.unlock() // Beat the queued event.
  context.dispatchEvent(new Event('statechange'))
  expect(second.dispose).toHaveBeenCalledOnce()
  frame()
  expect(createMix).toHaveBeenCalledTimes(3)
  expect(audio.stats()).toMatchObject({ state: 'running', interruptions: 2 })
  context.state = 'closed'
  context.dispatchEvent(new Event('statechange'))
  expect(graph().dispose).toHaveBeenCalledOnce()
  expect(audio.stats().state).toBe('locked')
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  expect(graph().mute).not.toHaveBeenCalled()
  audio.dispose()
})
