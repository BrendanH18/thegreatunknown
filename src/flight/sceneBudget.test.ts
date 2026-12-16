import { expect, it, vi } from 'vitest'
import { defaultSettings } from '../core'
import { createSceneBudget, requireScene, retired, sceneStats, SceneRefusal } from './sceneBudget'

it('books Low before the first compact canvas and preserves the preferred preset', async () => {
  const budget = createSceneBudget()
  const display = { compact: true, settings: defaultSettings() }
  const source = budget.reserve(display)
  expect(display.settings.preset).toBe('high')
  expect(source.ticket.preset).toBe('low')
  expect(() => budget.reserve(display)).toThrow(SceneRefusal)
  expect(() => budget.reserve(display)).toThrow(/Keep flying/)
  expect(sceneStats(source).devices).toBe(1)
  source.ticket.cancel()
  await retired(source.ticket)
  expect(budget.stats().charged.total).toBe(0)
})

it('requires an actual ready frame and keeps the source charged until confirmed retirement', async () => {
  const budget = createSceneBudget()
  const display = { compact: false, settings: defaultSettings() }
  const old = budget.reserve(display).ticket
  old.bind()
  expect(() => requireScene(old.adopt())).toThrow(SceneRefusal)
  old.presented(true)
  requireScene(old.adopt())
  const next = budget.reserve(display).ticket
  next.bind()
  next.presented(true)
  requireScene(next.adopt())
  let release!: () => void
  old.retire(
    new Promise<void>((resolve) => {
      release = resolve
    }),
  )
  expect(budget.stats().retiring).toBe(1)
  expect(() => requireScene(next.promote())).toThrow(/retired source/)
  expect(() => budget.reserve(display)).toThrow(SceneRefusal)
  release()
  await retired(old)
  requireScene(next.promote())
  expect(next.preview).toBe(false)
  next.retire(Promise.resolve())
  await retired(next)
  expect(budget.stats().devices).toBe(0)
})

it('reports an unconfirmed retirement and never frees bytes on a timeout or rejection', async () => {
  vi.useFakeTimers()
  try {
    const budget = createSceneBudget()
    const display = { compact: false, settings: defaultSettings() }
    const { ticket } = budget.reserve(display)
    ticket.bind()
    let fail!: () => void
    ticket.retire(
      new Promise<void>((_, reject) => {
        fail = () => reject(new Error('device lost'))
      }),
    )
    const expiry = expect(retired(ticket)).rejects.toThrow('retirement timed out')
    await vi.advanceTimersByTimeAsync(15000)
    await expiry
    expect(() => budget.reserve(display)).toThrow(SceneRefusal)
    fail()
    await expect(retired(ticket)).rejects.toThrow('retirement failed')
    expect(budget.stats().retiring).toBe(1)
    expect(budget.stats().charged.total).toBeGreaterThan(0)
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})
