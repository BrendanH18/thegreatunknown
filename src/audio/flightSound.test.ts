import { expect, it, vi } from 'vitest'
import type { Session } from '../core/contracts'
import { createFlightSoundOwner } from './flightSound'

function frame(volume = 0.7, paused = false) {
  return { flight: { paused }, settings: { volume } } as Session
}

function trial() {
  const device = () => ({
    unlock: vi.fn(async () => {}),
    cue: vi.fn(),
    update: vi.fn(),
    dispose: vi.fn(),
    stats: () => ({ state: 'running' }),
  })
  const first = device()
  const second = device()
  const create = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second)
  const owner = createFlightSoundOwner(create, () => true, vi.fn())
  const old = owner.prepare()
  const canvas = { focus: vi.fn() } as unknown as HTMLCanvasElement
  const next = { focus: vi.fn() } as unknown as HTMLCanvasElement
  function activate() {
    expect(old.adopt(canvas)).toBe(true)
    old.audio.update(frame(), 0)
    owner.choose(true)
  }
  return { owner, old, canvas, next, first, second, create, activate }
}

it('keeps prewarm, unsolicited unlock and a cancelled adoption silent', async () => {
  const { owner, old, canvas, create } = trial()
  old.audio.update(frame(), 1)
  old.audio.cue('jump')
  await old.audio.unlock()
  owner.choose(true)
  expect(create).not.toHaveBeenCalled()
  old.audio.dispose()
  expect(old.adopt(canvas)).toBe(false)
  owner.dispose()
  expect(owner.prepare().adopt(canvas)).toBe(false)
  expect(owner.stats().gate).toBe('disposed')
})

it('shares consent with Settings only on the active flight and leaves modal focus alone', async () => {
  const { owner, old, canvas, next, create, first } = trial()
  expect(old.controls.phase).toBeUndefined()
  old.adopt(canvas)
  old.controls.choose(true)
  expect(create).not.toHaveBeenCalled()
  old.audio.update(frame(0.7, true), 0)
  expect(old.controls.phase).toBe('fresh')
  old.controls.choose(true)
  expect(old.controls.phase).toBe('starting')
  await Promise.resolve()
  expect(owner.stats().gate).toBe('enabled')
  expect(canvas.focus).not.toHaveBeenCalled()

  const incoming = owner.prepare()
  incoming.adopt(next)
  incoming.audio.update(frame(), 1)
  expect(old.controls.phase).toBeUndefined()
  old.controls.choose(false)
  expect(incoming.controls.phase).toBe('enabled')
  incoming.controls.choose(false)
  expect(first.dispose).toHaveBeenCalledOnce()
  expect(owner.stats().gate).toBe('silent')
  old.controls.choose(true)
  expect(create).toHaveBeenCalledOnce()
  expect(next.focus).not.toHaveBeenCalled()
  owner.dispose()
})

it('keeps one settled graph through failure and commit, even after previous disposal', async () => {
  const { owner, old, canvas, next, first, create, activate } = trial()
  activate()
  await Promise.resolve()
  const failed = owner.prepare()
  failed.audio.update(frame(0), 1)
  failed.audio.cue('jump')
  failed.audio.dispose()
  expect(failed.adopt(next)).toBe(false)
  old.audio.cue('select')
  const applicant = owner.prepare()
  applicant.audio.update(frame(0), 1)
  expect(first.update).not.toHaveBeenCalled()
  expect(applicant.adopt(next)).toBe(true)
  applicant.audio.cue('jump')
  old.audio.update(frame(0), 1)
  old.audio.cue('alert')
  old.audio.dispose()
  expect(first.dispose).not.toHaveBeenCalled()
  const session = frame(0.6)
  applicant.audio.update(session, 1)
  applicant.audio.cue('scan')
  expect(first.update).toHaveBeenCalledExactlyOnceWith(session, 1)
  expect(first.cue.mock.calls).toEqual([['select'], ['scan']])
  expect(create).toHaveBeenCalledOnce()
  owner.choose(false)
  expect(canvas.focus).toHaveBeenCalledOnce()
  expect(next.focus).toHaveBeenCalledOnce()
  expect(first.dispose).toHaveBeenCalledOnce()
})

it('rejects a superseded applicant and late settlement for the departing flight', async () => {
  const { owner, activate, first, second, next } = trial()
  let finish!: () => void
  first.unlock.mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve
    }),
  )
  activate()
  const abandoned = owner.prepare()
  const chosen = owner.prepare()
  expect(abandoned.adopt(next)).toBe(false)
  expect(chosen.adopt(next)).toBe(true)
  expect(chosen.adopt(next)).toBe(false)
  chosen.audio.update(frame(), 1)
  expect(owner.stats().gate).toBe('silent')
  owner.choose(true)
  finish()
  await Promise.resolve()
  expect(first.dispose).toHaveBeenCalledOnce()
  expect(second.unlock).toHaveBeenCalledOnce()
  expect(owner.stats().gate).toBe('enabled')
  owner.dispose()
  chosen.audio.dispose()
  expect(second.dispose).toHaveBeenCalledOnce()
})

it('requires fresh consent after backgrounding and after restoring zero volume', async () => {
  const { owner, old, activate, create, first, second } = trial()
  activate()
  owner.choose(true)
  owner.background()
  await Promise.resolve()
  expect(first.unlock).toHaveBeenCalledOnce()
  expect(first.dispose).toHaveBeenCalledOnce()
  expect(owner.stats().gate).toBe('interrupted')
  old.audio.update(frame(0), 1)
  owner.choose(true)
  old.audio.update(frame(), 1)
  await old.audio.unlock()
  expect(create).toHaveBeenCalledOnce()
  owner.choose(true)
  await Promise.resolve()
  old.audio.dispose()
  expect(second.dispose).toHaveBeenCalledOnce()
  expect(old.adopt({} as HTMLCanvasElement)).toBe(false)
})

it('retires the active canvas on teardown even during startup', async () => {
  const { owner, old, first, activate, canvas } = trial()
  activate()
  owner.dispose()
  owner.dispose()
  await Promise.resolve()
  old.audio.update(frame(), 1)
  owner.choose(true)
  expect(first.dispose).toHaveBeenCalledOnce()
  expect(first.update).not.toHaveBeenCalled()
  expect(canvas.focus).toHaveBeenCalledOnce()
  expect(owner.stats()).toMatchObject({ gate: 'disposed', active: 0, ready: false })
})

it('waits for the adopted volume and ignores late input from the outgoing canvas', async () => {
  const { owner, old, activate, first, next, second } = trial()
  activate()
  await Promise.resolve()
  const incoming = owner.prepare()
  incoming.audio.update(frame(0), 1)
  expect(first.dispose).not.toHaveBeenCalled()
  expect(incoming.adopt(next)).toBe(true)
  owner.choose(true)
  expect(next.focus).not.toHaveBeenCalled()
  incoming.audio.update(frame(0), 1)
  expect(first.dispose).toHaveBeenCalledOnce()
  expect(owner.stats().gate).toBe('muted')
  incoming.audio.update(frame(0.2, true), 1)
  await old.audio.unlock()
  expect(second.unlock).not.toHaveBeenCalled()
  owner.choose(true)
  await Promise.resolve()
  old.audio.update(frame(0), 1)
  old.audio.dispose()
  incoming.audio.cue('jump')
  expect(second.cue).not.toHaveBeenCalled()
  incoming.audio.update(frame(0.2), 1)
  incoming.audio.cue('scan')
  expect(second.cue.mock.calls).toEqual([['scan']])
  owner.dispose()
  incoming.audio.dispose()
  expect(second.dispose).toHaveBeenCalledOnce()
})

it('does not transfer failed permission to a newly adopted view or steal focus on settlement', async () => {
  const { owner, activate, first, next, second, canvas } = trial()
  first.unlock.mockRejectedValueOnce(Error('permission denied'))
  activate()
  await Promise.resolve()
  expect(owner.stats().gate).toBe('retry')
  const incoming = owner.prepare()
  expect(incoming.adopt(next)).toBe(true)
  incoming.audio.update(frame(), 1)
  expect(owner.stats().gate).toBe('retry')
  expect(canvas.focus).toHaveBeenCalledOnce()
  expect(next.focus).not.toHaveBeenCalled()
  expect(second.unlock).not.toHaveBeenCalled()
  owner.choose(true)
  await Promise.resolve()
  expect(owner.stats().gate).toBe('enabled')
  expect(next.focus).toHaveBeenCalledOnce()
  owner.dispose()
})
