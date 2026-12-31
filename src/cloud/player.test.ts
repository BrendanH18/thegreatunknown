import { afterEach, expect, test, vi } from 'vitest'
import type { CloudSave } from '../core/cloudProtocol'
import * as archive from '../game/archive'
import type { SyncState } from '../game/archiveSync'
import * as clerk from './clerk'
import { createPlayer } from './player'
import * as service from './remote'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function signedInDevice() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout }))
  vi.spyOn(clerk, 'configuration').mockReturnValue({
    origin: 'https://clerk.example',
    selection: 'pilot',
    key: 'test',
  })
  vi.stubGlobal('localStorage', { getItem: () => 'user_A' })
  const device = archive.createPlayerArchive()
  const create = vi.spyOn(archive, 'createPlayerArchive').mockReturnValue(device)
  return { device, create }
}

test('a device flight opening during a retry stays offline until the server responds', async () => {
  const { device } = signedInDevice()
  vi.spyOn(device.transfer.log, 'state').mockImplementation(async (mode) => {
    if (mode === 'sol') await new Promise((resolve) => setTimeout(resolve, 500))
    return { base: null, pending: null, revision: 0 }
  })
  let reachable = false
  const list = vi.fn(async () => {
    await new Promise((resolve) => setTimeout(resolve, 1000))
    if (!reachable) throw new Error('Cloud unavailable')
    return { sol: [], unknown: [], sandbox: [] }
  })
  vi.spyOn(service, 'remoteSaves').mockReturnValue({ list, upload: vi.fn(), download: vi.fn() })
  const player = createPlayer(vi.fn())
  try {
    await vi.advanceTimersByTimeAsync(500)
    expect(player.status()).toBe('checking')
    await vi.advanceTimersByTimeAsync(500)
    expect(player.status()).toBe('offline')

    // Graphics finish opening the device flight halfway through the scheduled retry.
    await vi.advanceTimersByTimeAsync(5500)
    expect(list).toHaveBeenCalledTimes(2)
    expect(player.status()).toBe('offline')
    await vi.advanceTimersByTimeAsync(500)
    expect(player.status()).toBe('offline')

    reachable = true
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(500)
    expect(list).toHaveBeenCalledTimes(3)
    expect(player.status()).toBe('offline')
    await vi.advanceTimersByTimeAsync(500)
    expect(player.status()).toBe('checking')
    await vi.advanceTimersByTimeAsync(500)
    expect(player.status()).toBe('synced')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(list).toHaveBeenCalledTimes(3)
  } finally {
    player.dispose()
  }
})

test('an older list response cannot bring back cloud history after a restore lost its session', async () => {
  const { device } = signedInDevice()
  const head = {
    id: crypto.randomUUID(),
    digest: 'a'.repeat(64),
    size: 14,
    seed: 1,
    time: 0,
    savedAt: Date.now(),
  }
  const state = { base: head.id, pending: null, revision: 1 }
  vi.spyOn(device.transfer.log, 'state').mockImplementation(async (mode) =>
    mode === 'sol' ? state : { base: null, pending: null, revision: 0 },
  )
  vi.spyOn(service, 'remoteSaves').mockReturnValue({
    list: async () => {
      await new Promise((resolve) => setTimeout(resolve, 100))
      return { sol: [head], unknown: [], sandbox: [] }
    },
    upload: vi.fn(),
    download: vi.fn().mockRejectedValue(new clerk.SessionChanged()),
  })
  const player = createPlayer(vi.fn())
  try {
    await vi.advanceTimersByTimeAsync(100)
    expect(player.status()).toBe('synced')
    const offer = player.fromCloud('sol', state, head)
    const beforeExpiry = player.refresh()
    await vi.advanceTimersByTimeAsync(50)
    await expect(offer.apply(new AbortController().signal)).rejects.toThrow(clerk.SessionChanged)
    await vi.advanceTimersByTimeAsync(50)
    await beforeExpiry
    expect(player.status()).toBe('signIn')
    expect(player.history('sol')).toEqual([])
  } finally {
    player.dispose()
  }
})

test.each(['routine', 'pause', 'milestone'])(
  'an edit during a slow cloud upload respects the next %s sync',
  async (reason) => {
    const { device, create } = signedInDevice()
    // A receipt advances the base but cannot clear an edit made during the PUT.
    const empty: SyncState = { base: null, pending: null, revision: 0 }
    let slot = empty
    const { log } = device.transfer
    vi.spyOn(log, 'state').mockImplementation(async (mode) => (mode === 'sol' ? slot : empty))
    vi.spyOn(log, 'sending').mockResolvedValue(undefined)
    vi.spyOn(log, 'acknowledge').mockImplementation(async (_mode, sent, base) => {
      slot = { ...slot, base, pending: sent === slot ? null : slot.pending }
      return slot
    })
    vi.spyOn(device.transfer, 'queued').mockImplementation(async (_mode, state) => ({
      digest: state.pending!.digest,
      bytes: new Uint8Array(1),
    }))
    const uploads: string[] = []
    let head: CloudSave | undefined
    vi.spyOn(service, 'remoteSaves').mockReturnValue({
      list: async () => ({ sol: head ? [head] : [], unknown: [], sandbox: [] }),
      upload: async (_mode, { digest }) => {
        uploads.push(digest)
        await new Promise((resolve) => setTimeout(resolve, 5000))
        head = { id: crypto.randomUUID(), digest, size: 1, seed: 1, time: 0, savedAt: Date.now() }
        return head
      },
      download: vi.fn(),
    })
    const player = createPlayer(vi.fn())
    function write(routine = true) {
      const revision = slot.revision + 1
      const digest = String(revision)
      const pending = { revision, digest, request: digest, time: 0, seed: 1, savedAt: Date.now() }
      slot = { ...slot, revision, pending }
      create.mock.calls[0]![0]!.changed(routine)
    }
    try {
      await player.initialSync()
      write()
      await vi.advanceTimersByTimeAsync(4000)
      write(reason !== 'milestone')
      if (reason === 'pause') player.flushSync()
      await vi.advanceTimersByTimeAsync(1000)
      if (reason === 'routine') {
        expect(uploads).toEqual(['1'])
        expect(player.status()).toBe('pending')
        await vi.advanceTimersByTimeAsync(3000)
        write()
        await vi.advanceTimersByTimeAsync(16_999)
        expect(uploads).toEqual(['1'])
        await vi.advanceTimersByTimeAsync(1)
      }
      expect(uploads).toEqual(['1', reason === 'routine' ? '3' : '2'])
      await vi.advanceTimersByTimeAsync(5000)
      expect(player.status()).toBe('synced')
      expect(slot.pending).toBeNull()
    } finally {
      player.dispose()
    }
  },
)
