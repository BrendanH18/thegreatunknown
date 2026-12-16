import { describe, expect, it, vi } from 'vitest'
import type { Session } from '../core/contracts'
import { createGate } from './gate'

function flight(volume = 0.7, paused = false) {
  return { settings: { volume }, flight: { paused } } as Session
}

function deferred() {
  let resolve!: () => void
  let reject!: (reason: Error) => void
  const promise = new Promise<void>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

function setup() {
  let state = 'running'
  let visible = true
  const device = () => ({
    unlock: vi.fn(async () => {}),
    update: vi.fn(),
    cue: vi.fn(),
    stats: () => ({ state }),
    dispose: vi.fn(),
  })
  const first = device()
  const next = device()
  const create = vi.fn().mockReturnValueOnce(first).mockReturnValue(next)
  const changed = vi.fn()
  const gate = createGate(create, () => visible, changed)
  return {
    ...gate,
    create,
    changed,
    first,
    next,
    set: (value: string) => {
      state = value
    },
    hide: () => {
      visible = false
    },
    phase: () => gate.output.stats().gate,
  }
}

describe('explicit sound consent', () => {
  it('keeps flight gestures and zero volume from opening a device', async () => {
    const g = setup()
    g.output.update(flight(), 1)
    await g.output.unlock()
    g.output.cue('jump')
    g.silence()
    g.output.update(flight(0), 1)
    await g.enable()
    expect(g.phase()).toBe('muted')
    g.output.update(flight(), 1)
    expect(g.phase()).toBe('silent')
    expect(g.create).not.toHaveBeenCalled()
    await g.enable()
    expect(g.first.cue).not.toHaveBeenCalled()
    const session = flight(0.5, true)
    g.output.update(session, 1)
    expect(g.changed).toHaveBeenLastCalledWith('enabled', true)
    expect(g.first.update).toHaveBeenCalledWith(session, 1)
    g.output.update(flight(0), 1)
    expect(g.first.dispose).toHaveBeenCalledOnce()
  })

  it.each(['resolve', 'reject'])('ignores stale %s after background and retry', async (kind) => {
    const g = setup()
    const delayed = deferred()
    g.first.unlock.mockReturnValue(delayed.promise)
    const old = g.enable()
    await g.enable()
    expect(g.first.unlock).toHaveBeenCalledOnce()
    g.background()
    expect(g.phase()).toBe('interrupted')
    expect(g.first.dispose).toHaveBeenCalledOnce()
    const second = deferred()
    g.next.unlock.mockReturnValue(second.promise)
    const current = g.enable()
    if (kind === 'resolve') delayed.resolve()
    else delayed.reject(Error())
    await old
    expect(g.phase()).toBe('starting')
    second.resolve()
    await current
    g.output.update(flight(), 1)
    expect(g.next.update).toHaveBeenCalledOnce()
    g.output.dispose()
    g.output.dispose()
    await g.enable()
    expect(g.next.dispose).toHaveBeenCalledOnce()
    expect(g.create).toHaveBeenCalledTimes(2)
  })

  it('honours silent cancellation and disposal during settlement', async () => {
    const g = setup()
    const old = g.enable()
    g.silence()
    await old
    expect(g.phase()).toBe('silent')
    const next = g.enable()
    g.output.dispose()
    await next
    expect(g.phase()).toBe('disposed')
    expect(g.first.dispose).toHaveBeenCalledOnce()
    expect(g.next.dispose).toHaveBeenCalledOnce()
  })

  it('checks actual state after C609 settles, including an internal failure', async () => {
    const g = setup()
    g.set('failed')
    await g.enable()
    expect(g.phase()).toBe('retry')
    g.set('running')
    await g.enable()
    g.set('interrupted')
    g.output.update(flight(), 1)
    g.set('running')
    await g.output.unlock()
    g.output.update(flight(), 1)
    g.output.cue('select')
    expect(g.phase()).toBe('interrupted')
    expect(g.next.update).toHaveBeenCalledOnce()
    expect(g.next.cue).not.toHaveBeenCalled()
    await g.enable()
    g.output.cue('select')
    expect(g.next.cue).toHaveBeenCalledOnce()
    expect(g.next.unlock).toHaveBeenCalledTimes(2)
    expect(g.create).toHaveBeenCalledTimes(2)
  })

  it('blocks a hidden settlement even before the visibility notification', async () => {
    const g = setup()
    const old = g.enable()
    g.hide()
    await old
    await g.enable()
    g.output.update(flight(), 1)
    expect(g.phase()).toBe('interrupted')
    expect(g.first.dispose).toHaveBeenCalledOnce()
    expect(g.first.update).not.toHaveBeenCalled()
    expect(g.create).toHaveBeenCalledOnce()
  })
})
