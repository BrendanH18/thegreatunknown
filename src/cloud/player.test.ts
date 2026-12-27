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

test.each(['routine', 'pause', 'milestone'])(
  'an edit during a slow cloud upload respects the next %s sync',
  async (reason) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout }))
    vi.spyOn(clerk, 'configuration').mockReturnValue({
      origin: 'https://clerk.example',
      selection: 'pilot',
      key: 'test',
    })
    vi.stubGlobal('localStorage', { getItem: () => 'user_A' })

    // A receipt advances the base but cannot clear an edit made during the PUT.
    const empty: SyncState = { base: null, pending: null, revision: 0 }
    let slot = empty
    const device = archive.createPlayerArchive()
    const create = vi.spyOn(archive, 'createPlayerArchive').mockReturnValue(device)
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
