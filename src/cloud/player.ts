import type { Mode, OpenTransferWorld, SlotHeader } from '../core/contracts'
import {
  flightDate,
  flightLimit,
  saveModes,
  type CloudHistory,
  type CloudSave,
} from '../core/cloudProtocol'
import { createPlayerArchive, transferDetails } from '../game/archive'
import { recoverySlot } from '../game/autosave'
import type { SaveDetails } from '../game/saveDetails'
import {
  absent,
  ArchiveConflict,
  conflict,
  connections,
  isRow,
  transact,
} from '../game/archiveStorage'
import { firstOrbit, guestOrbit } from '../game/firstOrbit'
import { baseKey, queueSave, type SyncState } from '../game/archiveSync'
import {
  accountLinks,
  configuration,
  playAsGuest,
  playerSession,
  selectedPlayer,
  SessionChanged,
} from './clerk'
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

export function createPlayer(openWorld: OpenTransferWorld) {
  const lifetime = new AbortController()
  const { signal } = lifetime
  const config = configuration()
  const owner = config && selectedPlayer(config)
  const session = config && owner ? playerSession(config, owner) : undefined
  const remote = session && remoteSaves(session)
  const namespace = config && owner ? config.origin + '/' + owner : undefined
  const player = createPlayerArchive(
    namespace
      ? {
          namespace,
          changed: (routine) => {
            // Continuous flight can produce several writes during a retry
            // window. The newest request is already durable. Avoid retry
            // storms while offline or rate-limited.
            if (timer && (status === 'wait' || status === 'offline')) return
            if (routine && active) {
              again ??= 'routine'
              return
            }
            // Another mode may still need a pilot's decision after this
            // mode uploads. Keep its warning and the routine interval.
            const settled = ['synced', 'available', 'conflict', 'missing', 'inspect'].includes(
              status,
            )
            if (routine && (settled || deferred) && deferRoutine()) {
              if (status === 'synced') update('pending')
              return
            }
            if (status === 'synced') update('checking')
            void refresh()
          },
        }
      : undefined,
  )
  const autosave = recoverySlot(namespace, (header, copy, caller) =>
    player.transfer.preserveInterruption(header, copy, caller, checkPlayer),
  )
  const { log } = player.transfer
  let history: CloudHistory = { sol: [], unknown: [], sandbox: [] }
  let attention = new Map<Mode, Attention>()
  let status: SyncStatus = remote ? 'checking' : config ? 'guest' : 'device'
  const listeners = new Set<() => void>()
  let active: Promise<void> | undefined
  let again: 'routine' | 'now' | undefined
  let timer = 0
  let retryMs = 5000
  let nextRoutineSync = 0
  let deferred = false

  function update(next: SyncStatus) {
    status = next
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
    if (!signal.aborted && session?.current())
      timer = window.setTimeout(() => {
        timer = 0
        void refresh()
      }, ms)
  }

  function deferRoutine() {
    const wait = nextRoutineSync - performance.now()
    if (wait <= 0) return false
    if (!deferred) {
      deferred = true
      schedule(wait)
    }
    return true
  }

  // The restore replaced the slot while its old PUT was still in flight.
  // Only after that exact PUT is visible, publish the verified restore on
  // top of it. An unrelated cloud change must still follow normal review.
  async function requeueRestore(mode: Mode, state: SyncState, head: CloudSave) {
    if (!namespace || !state.base) conflict()
    const slot = await player.transfer.summary(mode, signal)
    if (slot.revision !== state.revision) conflict()
    const queued = await transact(
      connections(namespace),
      mode,
      signal,
      { write: true, track: mode, copy: baseKey(mode) },
      (row, store, revision, base) => {
        checkPlayer()
        if (base !== state.base || revision !== slot.revision || !isRow(row)) conflict()
        store.put(head.id, baseKey(mode))
        queueSave(store, row, slot, {
          ...(slot.savedAt && { savedAt: slot.savedAt }),
          ...(slot.preview && { preview: slot.preview }),
        })
      },
    )
    if (queued === absent) conflict()
    return log.state(mode, signal)
  }

  // Only a verified device write queues an upload. Automatic resume can
  // follow a newer cloud version at launch, never mid-flight.
  async function sync(remote: ReturnType<typeof remoteSaves>) {
    async function confirmedUpload(mode: Mode, state: SyncState, head: CloudSave) {
      const sent = await log.sent(mode, state, head.digest, signal)
      if (!sent?.pending) return
      // The head has advanced past the original precondition. Replaying
      // that request returns its existing receipt or a conflict. Identical
      // flight bytes alone could be an import from a different device.
      const bytes = await remote.download(mode, head, signal)
      try {
        const receipt = await remote.upload(
          mode,
          { bytes, digest: head.digest },
          sent.base,
          sent.pending.request,
          signal,
          sent.pending,
        )
        if (receipt.id === head.id) return sent
      } catch (error) {
        if (!(error instanceof StaleSave)) throw error
        await log.refused(mode, sent.pending.request, signal)
      }
    }

    // A concurrent restore can discover expiry while this pass is waiting.
    // Only a fresh pass can repopulate the signed-out pilot's history.
    const expired = () => signal.aborted || status === 'signIn'
    try {
      checkPlayer()
      // A reachable game origin can still have navigator.onLine === false
      // (notably WebKit on Linux). The save endpoint decides reachability.
      // A device flight can open mid-retry. Keep the offline notice until
      // the retry has a result, even if an online event triggered it.
      if (status !== 'offline') update('checking')
      const list = await remote.list(signal)
      checkPlayer()
      if (expired()) return
      // A successful list confirms the connection, even when a slow
      // upload still needs a receipt before we can say "up to date".
      if (status === 'offline') update('checking')
      // Edits made during the list request are already visible to this pass.
      if (again === 'routine') again = undefined
      const issues = new Map<Mode, Attention>()
      let failure: Error | undefined
      let checkFailure: Error | undefined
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
        if (head && head.id !== state.base && head.digest !== state.pending?.digest) {
          let previous: SyncState | undefined
          try {
            if (state.base || state.pending) previous = await confirmedUpload(mode, state, head)
          } catch (error) {
            signal.throwIfAborted()
            if (error instanceof SessionChanged || error instanceof RateLimit) throw error
            // A single unreadable file must not block uploads for other
            // flights. Preserve the restore and retry after publishing the list.
            issues.set(mode, state.pending ? 'conflict' : 'inspect')
            checkFailure ??= error as Error
            continue
          }
          if (!previous) {
            issues.set(mode, state.pending ? 'conflict' : 'available')
            continue
          }
          // Keep a newer autosave queued or republish the verified restore.
          state = state.pending
            ? await log.acknowledge(mode, previous, head.id, signal)
            : await requeueRestore(mode, state, head)
        }
        // Still compare the remaining modes after one upload fails.
        if (!state.pending || failure) continue
        const row = await player.transfer
          .queued(mode, state, signal)
          .catch(async (error: unknown) => {
            signal.throwIfAborted()
            // A newer autosave warrants an immediate retry. If the same
            // request no longer matches its slot, avoid retrying forever.
            if (
              error instanceof ArchiveConflict &&
              (await log.state(mode, signal)).pending?.request !== state.pending?.request
            )
              throw error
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
          if (!duplicate) await log.sending(mode, state, signal)
          const result = duplicate
            ? head
            : await remote.upload(
                mode,
                row,
                state.base,
                state.pending.request,
                signal,
                state.pending,
              )
          checkPlayer()
          const after = await log.acknowledge(mode, state, result.id, signal)
          if (after.pending) again ??= 'routine'
          if (!duplicate) {
            list[mode] = [result, ...list[mode]].slice(0, 3)
            // The device continues writing during long manoeuvres. Coalesce
            // routine uploads so a few seconds of thrust cannot consume all
            // three cloud versions. Milestones and pauses bypass this delay.
            nextRoutineSync = performance.now() + 20000
          }
        } catch (error) {
          failure = error as Error
        }
      }
      checkPlayer()
      if (expired()) return
      history = list
      attention = issues
      if (failure) throw failure
      if (checkFailure) throw checkFailure
      retryMs = 5000
      const priority = (['conflict', 'inspect', 'missing', 'available'] as const).find((kind) =>
        saveModes.some((mode) => issues.get(mode) === kind),
      )
      // An edit can arrive before the preceding PUT sets its deadline.
      // A pause or milestone during the same request still takes priority.
      if (again === 'routine' && deferRoutine()) again = undefined
      update(priority ?? (again || deferred ? 'pending' : 'synced'))
    } catch (error) {
      if (expired()) return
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
    if (!remote || signal.aborted || (status === 'wait' && timer)) return Promise.resolve()
    if (active) {
      again = 'now'
      return active
    }
    clearTimeout(timer)
    timer = 0
    deferred = false
    active = Promise.resolve()
      .then(async () => {
        do {
          again = undefined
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
    local?: { mode: Mode; savedAt?: number; retryDigest?: string; currentRevision?: number },
  ): Promise<TransferOffer> {
    checkPlayer()
    const source = transferDetails(bytes)
    const { mode } = source
    if (local && mode !== local.mode) conflict()
    const state = await log.state(mode, caller)
    if (local?.currentRevision !== undefined && local.currentRevision !== state.revision) conflict()
    return {
      mode,
      source: local?.savedAt ? { ...source, savedAt: local.savedAt } : source,
      revision: state.revision,
      async apply(s) {
        checkPlayer()
        return player.transfer.replace(mode, state, bytes, openWorld, s, local)
      },
    }
  }
  return {
    archive: player.live,
    details: player.transfer.details,
    hasCheckpoint: player.transfer.hasCheckpoint,
    commitId: player.transfer.commitId,
    keptSeparate: player.transfer.keptSeparate,
    autosave,
    current: () => !signal.aborted && (!config || owner === selectedPlayer(config)),
    openAccount() {
      // A guest opening Account in flight isn't resuming a pilot launch.
      const pending = session?.current() ? window.history.state?.pendingStart : undefined
      location.assign(accountLinks(pending, 'history').signInUrl)
    },
    firstOrbit: namespace ? firstOrbit(namespace) : guestOrbit,
    configured: !!config,
    signedIn: !!session,
    email: () => (status === 'signIn' ? undefined : session?.email()),
    async leaveAccount(signingOut: boolean, caller: AbortSignal) {
      caller.throwIfAborted()
      if (!session || !config) throw new SessionChanged()
      if (signingOut) return await session.signOut(caller)
      // Another tab may already have selected a different pilot.
      if (!session.current() && selectedPlayer(config)) throw new SessionChanged()
      playAsGuest(config)
    },
    status: () => status,
    watch(fn: () => void, until: AbortSignal) {
      listeners.add(fn)
      until.addEventListener('abort', () => listeners.delete(fn), { once: true })
    },
    refresh,
    flushSync() {
      if (deferred || (active && again === 'routine')) void refresh()
    },
    initialSync: () => active,
    history: (mode: Mode) => history[mode],
    attention: (mode: Mode) => attention.get(mode),
    state: log.state,
    deviceSlot: player.transfer.summary,
    hasBackup: player.transfer.hasBackup,
    savedRetry: player.transfer.savedRetry,
    async fromRetry(mode: Mode, digest: string, caller: AbortSignal) {
      checkPlayer()
      const retry = await player.transfer.savedRetry(mode, caller)
      if (retry?.digest !== digest) conflict()
      const file = await player.live.exportPreserved(mode, digest, caller)
      if (!file) conflict()
      return offer(new Uint8Array(await file.arrayBuffer()), caller, {
        mode,
        retryDigest: digest,
        ...(retry.savedAt && { savedAt: retry.savedAt }),
      })
    },
    async fromFile(file: Blob, caller: AbortSignal) {
      if (!file.size || file.size > flightLimit) throw new RangeError('Invalid file size')
      return offer(new Uint8Array(await file.arrayBuffer()), caller)
    },
    async fromBackup(mode: Mode, caller: AbortSignal) {
      const backup = await player.transfer.backup(mode, caller)
      if (!backup) return null
      const { bytes, ...details } = backup
      return offer(bytes, caller, { mode, ...details })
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
          const bytes = await remote.download(mode, save, s).catch((error: unknown) => {
            if (error instanceof SessionChanged) signedOut()
            throw error
          })
          checkPlayer()
          const savedAt = flightDate(save)
          return player.transfer.replace(mode, state, bytes, openWorld, s, {
            ...(savedAt && { savedAt }),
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
