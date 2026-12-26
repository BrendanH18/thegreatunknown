import type { Mode, OpenStoredWorld, SlotHeader } from '../core/contracts'
import { flightLimit, saveModes, type CloudHistory, type CloudSave } from '../core/cloudProtocol'
import { createPlayerArchive, transferDetails } from '../game/archive'
import { recoverySlot } from '../game/autosave'
import type { SaveDetails } from '../game/saveDetails'
import { ArchiveConflict, conflict } from '../game/archiveStorage'
import { firstOrbit, guestOrbit } from '../game/firstOrbit'
import type { SyncState } from '../game/archiveSync'
import { configuration, playAsGuest, playerSession, selectedPlayer, SessionChanged } from './clerk'
import { RateLimit, remoteSaves, StaleSave } from './remote'

export type SyncStatus =
  | 'guest'
  | 'device'
  | 'checking'
  | 'offline'
  | 'signIn'
  | 'wait'
  | 'pending'
  | 'conflict'
  | 'missing'
  | 'available'
  | 'synced'
  | 'inspect'
type Attention = Extract<SyncStatus, 'conflict' | 'available' | 'inspect' | 'missing'>
export const statusText: Record<SyncStatus, string> = {
  guest: 'Playing as a guest',
  device: 'Guest · Local saves',
  checking: 'Checking cloud saves…',
  offline: 'Sync paused · Will retry online',
  signIn: 'Sync paused · Sign in again',
  wait: 'Sync paused · Retrying in a minute',
  pending: 'Saved locally · Upload pending',
  conflict: 'Two saves · Choose which to keep',
  missing: 'Cloud copy missing · Check device save',
  available: 'Cloud save available',
  synced: 'Cloud up to date',
  inspect: 'Sync paused · Check local saves',
}

export interface TransferOffer {
  mode: Mode
  revision: number
  source: Pick<SlotHeader, 'seed' | 'time'> & SaveDetails
  apply(signal: AbortSignal): Promise<SlotHeader>
}

export function createPlayer(openWorld: OpenStoredWorld) {
  const lifetime = new AbortController()
  const { signal } = lifetime
  const config = configuration()
  const owner = config && selectedPlayer(config)
  const session = config && owner ? playerSession(config, owner) : undefined
  const remote = session && remoteSaves(session)
  const namespace = config && owner ? config.origin + '/' + owner : undefined
  const autosave = recoverySlot(namespace)
  let leaving = false
  window.addEventListener(
    'pageshow',
    () => {
      leaving = false
    },
    { signal },
  )
  const player = createPlayerArchive(
    namespace
      ? {
          namespace,
          changed: () => {
            // Invalidate a previous success even if a sync is already running.
            if (status === 'synced') update('checking')
            void refresh()
          },
        }
      : undefined,
  )
  const { log } = player.transfer
  let history: CloudHistory = { sol: [], unknown: [], sandbox: [] }
  let attention = new Map<Mode, Attention>()
  // The account-wide status may describe a different mode than the flight just saved.
  const confirmed = new Map<Mode, number>()
  let status: SyncStatus = remote ? 'checking' : config ? 'guest' : 'device'
  const listeners = new Set<() => void>()
  let active: Promise<void> | undefined
  let again = false
  let timer = 0
  let retryMs = 5000

  function update(next: SyncStatus) {
    status = next
    if (next === 'signIn' || next === 'checking') confirmed.clear()
    if (!signal.aborted) for (const fn of listeners) fn()
  }

  function checkPlayer() {
    signal.throwIfAborted()
    if (config && owner !== selectedPlayer(config)) throw new SessionChanged()
  }

  function signedOut() {
    history = { sol: [], unknown: [], sandbox: [] }
    attention.clear()
    update('signIn')
  }

  function schedule(ms: number) {
    clearTimeout(timer)
    if (!signal.aborted && session?.current()) timer = window.setTimeout(() => void refresh(), ms)
  }

  // Only a verified device write queues an upload. A remote head appearing
  // on a second device is offered for review, never auto-loaded into play.
  async function sync(remote: ReturnType<typeof remoteSaves>) {
    try {
      checkPlayer()
      // A reachable game origin can still have navigator.onLine === false
      // (notably WebKit on Linux). The save endpoint decides reachability.
      update('checking')
      const list = await remote.list(signal)
      checkPlayer()
      const issues = new Map<Mode, Attention>()
      let failure: Error | undefined
      for (const mode of saveModes) {
        const head = list[mode][0]
        let state: SyncState
        try {
          state = await log.state(mode, signal)
        } catch {
          signal.throwIfAborted()
          issues.set(mode, 'inspect')
          continue
        }
        if (!head && state.base) {
          // An empty catalog after a server restore is not an invitation
          // to publish every device copy. Ask before recreating the slot.
          issues.set(mode, 'missing')
          continue
        }
        if (!state.pending) {
          if (head && head.id !== state.base) issues.set(mode, 'available')
          else if (head) confirmed.set(mode, state.revision)
          continue
        }
        if (head?.digest !== state.pending.digest && (head?.id ?? null) !== state.base) {
          issues.set(mode, 'conflict')
          continue
        }
        // Still compare the remaining modes after one upload fails.
        if (failure) continue
        const row = await player.transfer.queued(mode, state, signal).catch(() => {
          signal.throwIfAborted()
          return null
        })
        if (!row) {
          issues.set(mode, 'inspect')
          continue
        }
        // The server may have committed before a lost response or tab close.
        // Verify the local bytes even if we already have a matching receipt.
        const duplicate = head?.digest === row.digest
        try {
          const result = duplicate
            ? head
            : await remote.upload(
                mode,
                row,
                state.base,
                state.pending.request,
                signal,
                state.pending.preview,
              )
          checkPlayer()
          const after = await log.acknowledge(mode, state, result.id, signal)
          if (after.pending) again = true
          else confirmed.set(mode, after.revision)
          if (!duplicate) list[mode] = [result, ...list[mode]].slice(0, 3)
        } catch (error) {
          failure = error as Error
        }
      }
      checkPlayer()
      history = list
      attention = issues
      if (failure) throw failure
      retryMs = 5000
      const priority = (['conflict', 'inspect', 'missing', 'available'] as const).find((kind) =>
        saveModes.some((mode) => issues.get(mode) === kind),
      )
      update(priority ?? (again ? 'pending' : 'synced'))
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof SessionChanged) {
        signedOut()
        return
      }
      if (error instanceof RateLimit) {
        update('wait')
        schedule(60000)
        return
      }
      if (error instanceof StaleSave || error instanceof ArchiveConflict) {
        update('pending')
        schedule(1200)
        return
      }
      update('offline')
      schedule(retryMs)
      retryMs = Math.min(120000, retryMs * 2)
    }
  }
  function refresh(): Promise<void> {
    if (!remote || signal.aborted) return Promise.resolve()
    if (active) {
      again = true
      return active
    }
    clearTimeout(timer)
    active = Promise.resolve()
      .then(async () => {
        do {
          again = false
          await sync(remote)
        } while (
          again &&
          !signal.aborted &&
          status !== 'wait' &&
          status !== 'offline' &&
          status !== 'signIn'
        )
      })
      .finally(() => {
        active = undefined
      })
    return active
  }
  if (session) {
    window.addEventListener('online', () => void refresh(), { signal })
    window.addEventListener('offline', () => update('offline'), { signal })
    window.addEventListener('focus', () => void refresh(), { signal })
    window.addEventListener(
      'storage',
      () => {
        if (!session.current()) {
          clearTimeout(timer)
          signedOut()
        }
      },
      { signal },
    )
    void refresh()
  }

  async function offer(
    bytes: Uint8Array<ArrayBuffer>,
    caller: AbortSignal,
    savedAt?: number,
  ): Promise<TransferOffer> {
    checkPlayer()
    const source = { ...transferDetails(bytes), ...(savedAt && { savedAt }) }
    const { mode } = source
    const state = await log.state(mode, caller)
    return {
      mode,
      source,
      revision: state.revision,
      async apply(s) {
        checkPlayer()
        return player.transfer.replace(mode, state, bytes, openWorld, s, source)
      },
    }
  }
  return {
    archive: player.live,
    details: player.transfer.details,
    autosave,
    current: () => !signal.aborted && (!config || owner === selectedPlayer(config)),
    leaving: () => leaving,
    // Reuse the in-flight confirmation. A cancelled or failed sign-out
    // must immediately restore the accidental-navigation warning.
    openAccount() {
      leaving = true
      try {
        location.assign('/account')
      } catch (error) {
        leaving = false
        throw error
      }
    },
    firstOrbit: namespace ? firstOrbit(namespace) : guestOrbit,
    configured: !!config,
    signedIn: !!session,
    email: () => (status === 'signIn' ? undefined : session?.email()),
    async leaveAccount(signingOut: boolean, caller: AbortSignal) {
      caller.throwIfAborted()
      if (!session || !config) throw new SessionChanged()
      leaving = true
      try {
        if (signingOut) return await session.signOut(caller)
        // Another tab may already have selected a different pilot.
        if (!session.current() && selectedPlayer(config)) throw new SessionChanged()
        playAsGuest(config)
      } catch (error) {
        leaving = false
        throw error
      }
    },
    status: () => status,
    confirmed: (slot: SlotHeader) => confirmed.get(slot.mode) === slot.revision,
    watch(fn: () => void, until: AbortSignal) {
      listeners.add(fn)
      until.addEventListener('abort', () => listeners.delete(fn), { once: true })
    },
    refresh,
    initialSync: () => active,
    history: (mode: Mode) => history[mode],
    attention: (mode: Mode) => attention.get(mode),
    state: log.state,
    deviceSlot: player.transfer.summary,
    hasBackup: player.transfer.hasBackup,
    async guestSlot(mode: Mode, caller: AbortSignal) {
      const guest = createPlayerArchive()
      try {
        return await guest.transfer.summary(mode, caller)
      } finally {
        guest.live.dispose()
      }
    },
    async fromFile(file: Blob, caller: AbortSignal) {
      if (!file.size || file.size > flightLimit) throw new RangeError('Invalid file size')
      return offer(new Uint8Array(await file.arrayBuffer()), caller)
    },
    async fromGuest(mode: Mode, caller: AbortSignal) {
      if (!session) throw new SessionChanged()
      const guest = createPlayerArchive()
      try {
        const { bytes, savedAt } = await guest.transfer.source(mode, caller)
        return await offer(bytes, caller, savedAt)
      } finally {
        guest.live.dispose()
      }
    },
    async fromBackup(mode: Mode, caller: AbortSignal) {
      const file = await player.transfer.backup(mode, caller)
      if (!file) return null
      return offer(new Uint8Array(await file.arrayBuffer()), caller)
    },
    fromCloud(mode: Mode, state: SyncState, choice: CloudSave): TransferOffer {
      const head = history[mode][0]
      const save = history[mode].find(
        (item) => item.id === choice.id && item.digest === choice.digest,
      )
      if (!remote || !head || !save) conflict()
      return {
        mode,
        source: save,
        revision: state.revision,
        async apply(s) {
          checkPlayer()
          const bytes = await remote.download(mode, save, s)
          checkPlayer()
          return player.transfer.replace(mode, state, bytes, openWorld, s, {
            savedAt: save.savedAt,
            remote: { head: head.id, latest: head.id === save.id, digest: save.digest },
          })
        },
      }
    },
    async keepDevice(mode: Mode, state: SyncState, head: CloudSave | null, caller: AbortSignal) {
      checkPlayer()
      if (!remote || !state.pending || history[mode][0]?.id !== head?.id) conflict()
      if (!head && attention.get(mode) !== 'missing') conflict()
      await log.retryAgainst(mode, state, head?.id ?? null, caller)
      await refresh()
    },
    dispose() {
      lifetime.abort()
      clearTimeout(timer)
      listeners.clear()
      autosave.dispose()
      player.live.dispose()
    },
  }
}
export type FlightPlayer = ReturnType<typeof createPlayer>
