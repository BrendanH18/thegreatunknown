import type { Mode } from '../core/contracts'
import { isMode, saveModes, sha256, uuid } from '../core/cloudProtocol'
import type { Autosave } from './autosave'

const database = 'thegreatunknown-archive'
const slots = 'slots'
export const absent = Symbol('empty slot')
export const recoveryKey = ['autosave', 1]

// Match the homepage's key-only check, including autosave-only guests.
// No database enumeration, creation, pilot archive or flight data required.
export async function hasGuestFlight() {
  try {
    const found = await transaction<boolean>(
      connections(),
      AbortSignal.timeout(3000),
      {},
      (store, done) => {
        const current = saveModes.map((mode) => store.getKey(mode))
        const copy = store.getKey(recoveryKey)
        // Requests in the same transaction finish in submission order.
        copy.onsuccess = () =>
          done(copy.result !== undefined || current.some((request) => request.result !== undefined))
      },
    )
    return found === true
  } catch {
    // Guest play stays available with storage blocked.
    return false
  }
}

export class ArchiveConflict extends Error {}

export function conflict(): never {
  throw new ArchiveConflict('Voyage changed. Inspect the slot again.')
}

// Never leave a blocked request with a continuation into a write transaction.
// IDBOpenDBRequest itself has no cancel method. Count it until its terminal event.
export function connections(profile?: string) {
  const name = profile ? database + '/' + profile : database
  let opening = 0
  return (create: boolean, signal: AbortSignal) =>
    new Promise<IDBDatabase | null>((resolve, reject) => {
      signal.throwIfAborted()
      if (opening >= 3) throw new Error('Archive opens pending. Close other tabs and retry.')
      const request = indexedDB.open(name, 1)
      opening++
      let retired = false
      let missing = false
      function retire(reason: unknown) {
        retired = true
        signal.removeEventListener('abort', cancel)
        reject(reason)
      }
      function cancel() {
        retire(signal.reason)
      }
      signal.addEventListener('abort', cancel, { once: true })
      request.onblocked = () => retire(new Error('Close other game tabs and retry'))
      request.onupgradeneeded = (event) => {
        try {
          if (retired || event.oldVersion !== 0 || !create) {
            missing = event.oldVersion === 0 && !create
            request.transaction!.abort()
          } else request.result.createObjectStore(slots)
        } catch (error) {
          retire(error)
          request.transaction?.abort()
        }
      }
      request.onerror = () => {
        opening--
        signal.removeEventListener('abort', cancel)
        if (missing && request.error?.name === 'AbortError') resolve(null)
        else reject(request.error)
      }
      request.onsuccess = () => {
        opening--
        signal.removeEventListener('abort', cancel)
        const db = request.result
        if (retired) db.close()
        else {
          db.onversionchange = () => db.close()
          resolve(db)
        }
      }
    })
}

export interface Row {
  readonly bytes: Uint8Array<ArrayBuffer>
  readonly digest: string
}

export function isRow(value: unknown): value is Row {
  return (
    !!value &&
    typeof value === 'object' &&
    Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).length === 2 &&
    'bytes' in value &&
    value.bytes instanceof Uint8Array &&
    value.bytes.buffer instanceof ArrayBuffer &&
    value.bytes.byteLength === value.bytes.buffer.byteLength &&
    'digest' in value &&
    typeof value.digest === 'string'
  )
}

export function equalBytes(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

export function equalRows(a: Row, b: Row) {
  if (Object.keys(a)[0] !== Object.keys(b)[0]) return false
  return a.digest === b.digest && equalBytes(a.bytes, b.bytes)
}

// Only archive-owned buffers. Detach large payloads after their last use
// rather than keeping them live through commit and the next operation.
function release(row: Row) {
  if (row.bytes.length > 1024 * 1024) structuredClone(null, { transfer: [row.bytes.buffer] })
}

// The high-water mark survives damage to the header. Sample it in the
// same transaction as the slot and advance it only with a successful put.
export function counter(mode: Mode) {
  return ['revision', mode]
}

// Leave the four-field transfer header and its digest unchanged. A previous
// client can still write a slot, so only trust a date bound to these bytes.
const dateKey = (mode: Mode) => ['saved-at', mode]
export const checkpointKey = (mode: Mode) => ['before-approach', mode]

export function isSaveDate(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value < 8.64e15
}

// This history belongs to this device's exact revision. It stays out of
// exported flights and never follows an unrelated file into the slot.
export interface LocalHistory {
  checkpoint?: string
  unchecked?: true
  retry?: true
}

export function stamp(
  store: IDBObjectStore,
  mode: Mode,
  digest: string,
  savedAt: number | undefined,
  commitId?: string,
  history?: LocalHistory,
) {
  if (savedAt || commitId || history?.checkpoint || history?.retry)
    store.put(
      { digest, ...(savedAt && { savedAt }), ...(commitId && { commitId }), ...history },
      dateKey(mode),
    )
  else store.delete(dateKey(mode))
  if (!history?.checkpoint) store.delete(checkpointKey(mode))
}

// Start requests synchronously. Cancellation rolls back the entire batch.
async function transaction<T>(
  open: ReturnType<typeof connections>,
  signal: AbortSignal,
  options: { write?: boolean; create?: boolean },
  start: (store: IDBObjectStore, done: (result: T) => void, fail: (error: unknown) => void) => void,
): Promise<T | typeof absent> {
  const db = await open(!!options.create, signal)
  try {
    signal.throwIfAborted()
    if (!db) {
      return absent
    }
    const tx = db.transaction(slots, options.write ? 'readwrite' : 'readonly')
    return new Promise<T>((resolve, reject) => {
      let result: T
      let failure: unknown
      function abort(reason: unknown) {
        // An abort during a put can make the following request throw
        // TransactionInactiveError. Preserve the original cancellation.
        failure ??= reason
        try {
          tx.abort()
        } catch {
          // Commit may already be irreversible. Only the terminal event decides.
        }
      }
      const cancel = () => {
        abort(signal.reason)
        // A queued reader has no commit to wait for. WebKit can defer the
        // abort event behind a writer. Release the caller immediately.
        if (!options.write) reject(signal.reason)
      }
      const clear = () => signal.removeEventListener('abort', cancel)
      signal.addEventListener('abort', cancel, { once: true })
      tx.oncomplete = () => {
        clear()
        resolve(result)
      }
      tx.onabort = () => {
        clear()
        reject(failure ?? tx.error ?? new Error('Archive transaction aborted'))
      }
      tx.onerror = (event) => {
        // Explicit rollback even when another listener prevents the default.
        const error = failure ?? (event.target as IDBRequest).error
        abort(error)
        clear()
        reject(error)
      }
      try {
        start(
          tx.objectStore(slots),
          (value) => {
            result = value
          },
          abort,
        )
      } catch (error) {
        // No write callback can have run if opening a cursor threw. An
        // empty transaction need not deliver another request event.
        abort(error)
        clear()
        reject(error)
      }
    })
  } finally {
    db?.close()
  }
}

// Cursors distinguish absence from a stored null or undefined. The revision
// and optional preservation key are read in the same transaction as the row.
export function transact<T>(
  open: ReturnType<typeof connections>,
  key: IDBValidKey,
  signal: AbortSignal,
  options: {
    track?: Mode
    write?: boolean
    create?: boolean
    copy?: IDBValidKey
    original?: IDBValidKey
    backup?: IDBValidKey
    protectRecovery?: Mode
  },
  visit: (
    value: unknown,
    store: IDBObjectStore,
    revision: number,
    copy: unknown,
    original?: unknown,
    backup?: unknown,
  ) => T,
) {
  return transaction<T>(open, signal, options, (store, done, fail) => {
    const mark = options.track && store.openCursor(counter(options.track))
    const copy = options.copy !== undefined ? store.openCursor(options.copy) : undefined
    // A cloud restore can need three independent comparisons in one
    // transaction: the remote base, preservation key and damaged backup.
    const original = options.original !== undefined ? store.openCursor(options.original) : undefined
    const backup = options.backup !== undefined ? store.openCursor(options.backup) : undefined
    const recovery = options.protectRecovery && store.openCursor(recoveryKey)
    const request = store.openCursor(key)
    request.onsuccess = () => {
      try {
        signal.throwIfAborted()
        // A different tab can close while an import is verifying the world.
        // Preserve its checkpoint and the revision it needs to resume.
        if (recovery?.result) {
          const record = (recovery.result.value as Autosave | undefined)?.record
          const mode = record?.voyage?.snapshot?.journal?.mode
          if (!mode || !isMode(mode) || mode === options.protectRecovery) conflict()
        }
        const revision = mark?.result ? mark.result.value : 0
        if (!Number.isSafeInteger(revision) || (mark?.result && revision <= 0)) conflict()
        done(
          visit(
            request.result ? request.result.value : absent,
            store,
            revision,
            copy?.result ? copy.result.value : absent,
            original?.result ? original.result.value : absent,
            backup?.result ? backup.result.value : absent,
          ),
        )
      } catch (error) {
        fail(error)
      }
    }
  })
}

export function scanKeys(
  open: ReturnType<typeof connections>,
  range: IDBKeyRange,
  signal: AbortSignal,
  visit: (key: IDBValidKey) => boolean,
) {
  return transaction<void>(open, signal, {}, (store, done, fail) => {
    const request = store.openKeyCursor(range)
    request.onsuccess = () => {
      try {
        signal.throwIfAborted()
        const cursor = request.result
        if (cursor && visit(cursor.key)) cursor.continue()
        else done()
      } catch (error) {
        fail(error)
      }
    }
  })
}

export async function hasKey(
  open: ReturnType<typeof connections>,
  key: IDBValidKey,
  signal: AbortSignal,
) {
  let found = false
  await scanKeys(open, IDBKeyRange.only(key), signal, () => {
    found = true
    return false
  })
  return found
}

// Track both observations from the same readonly snapshot. Export deliberately
// uses access without a comparison so a malformed counter cannot block backup.
export async function observe(
  open: ReturnType<typeof connections>,
  mode: Mode,
  signal: AbortSignal,
): Promise<{ value: unknown; mark: number; savedAt?: number; commitId?: string } & LocalHistory> {
  const snapshot = await transact(
    open,
    mode,
    signal,
    { track: mode, copy: dateKey(mode) },
    (value, _, mark, copy) => {
      const stamp = copy as
        ({ digest?: string; savedAt?: number; commitId?: string } & LocalHistory) | null
      if (!isRow(value) || stamp?.digest !== value.digest) return { value, mark }
      const { savedAt, commitId, checkpoint, retry, unchecked } = stamp
      return {
        value,
        mark,
        ...(typeof checkpoint === 'string' &&
          sha256.test(checkpoint) && { checkpoint, ...(unchecked === true && { unchecked }) }),
        ...(retry === true && { retry }),
        ...(typeof commitId === 'string' && uuid.test(commitId) && { commitId }),
        ...(isSaveDate(savedAt) && { savedAt }),
      }
    },
  )
  signal.throwIfAborted()
  return snapshot === absent ? { value: absent, mark: 0 } : snapshot
}

export async function access(
  open: ReturnType<typeof connections>,
  mode: Mode,
  signal: AbortSignal,
  compare?: {
    previous: Row | typeof absent
    mark: number
    next?: Row
    revision?: number
    savedAt?: number
    commitId?: string
    history?: LocalHistory
  },
  commit?: {
    key?: IDBValidKey
    original?: IDBValidKey
    backup?: IDBValidKey
    protectRecovery?: boolean
    apply(
      store: IDBObjectStore,
      previous: Row | typeof absent,
      extra: unknown,
      original?: unknown,
      backup?: unknown,
    ): void
  },
): Promise<unknown> {
  const options = compare
    ? {
        track: mode,
        write: !!compare.next,
        create: !!compare.next,
        ...(commit?.key !== undefined && { copy: commit.key }),
        ...(commit?.original !== undefined && { original: commit.original }),
        ...(commit?.backup !== undefined && { backup: commit.backup }),
        ...(commit?.protectRecovery && { protectRecovery: mode }),
      }
    : {}
  const result = await transact(
    open,
    mode,
    signal,
    options,
    (value, store, mark, extra, original, backup) => {
      if (!compare) return value
      if (mark !== compare.mark) conflict()
      const { previous, next, revision } = compare
      if (previous === absent) {
        if (value !== absent) conflict()
      } else {
        if (!isRow(value) || !equalRows(value, previous)) conflict()
        release(value)
      }
      if (next && commit) commit.apply(store, previous, extra, original, backup)
      if (previous !== absent) release(previous)
      if (next) {
        if (!revision || revision <= mark) conflict()
        store.put(next, mode)
        store.put(revision, counter(mode))
        stamp(store, mode, next.digest, compare.savedAt, compare.commitId, compare.history)
        release(next)
      }
      return true
    },
  )
  if (compare && result === absent) conflict()
  return result
}

// Queue all the small metadata reads for one page in a single readonly
// transaction. The caller supplies only the exact keys visible on that page.
export async function readPageMetadata(
  open: ReturnType<typeof connections>,
  keys: IDBValidKey[],
  signal: AbortSignal,
) {
  if (!keys.length) return []
  const reads = await transaction<IDBRequest<unknown>[]>(open, signal, {}, (store, done) => {
    done(keys.map((key) => store.get(key)))
  })
  return reads === absent ? [] : reads.map((read) => read.result)
}
