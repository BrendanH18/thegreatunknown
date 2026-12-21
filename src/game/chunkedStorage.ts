import type { Mode, SlotHeader, FlightRecord } from '../core/contracts'
import { limit } from './archiveCodec'
import {
  check,
  decodeHead,
  decodeTable,
  hashText,
  headText,
  pieces,
  type Entry,
  type Selection,
} from './chunkedCodec'
import { digest, partLimit } from './chunkedDigest'

// Hard-coded isolation. There is no database-name parameter, upgrade from
// another format, cleanup task or reference to either game database.
export const database = 'c1907-private-chunk-trial'
const stores = ['heads', 'versions', 'parts']
let opening = 0
function open(signal: AbortSignal) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    signal.throwIfAborted()
    if (opening >= 3) throw Error('Pending archive connections')
    const request = indexedDB.open(database, 1)
    opening++
    let retired = false
    const cancel = () => {
      retired = true
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
    const clear = () => signal.removeEventListener('abort', cancel)
    request.onblocked = () => {
      clear()
      retired = true
      reject(Error('Experiment blocked'))
    }
    request.onupgradeneeded = (event) => {
      if (retired || event.oldVersion !== 0) {
        request.transaction!.abort()
        return
      }
      for (const name of stores) request.result.createObjectStore(name)
    }
    request.onerror = () => {
      opening--
      clear()
      reject(request.error)
    }
    request.onsuccess = () => {
      opening--
      clear()
      if (retired) request.result.close()
      else resolve(request.result)
    }
  })
}

// Every yield is one IDB request. Resume synchronously inside its callback
// so a transaction cannot silently commit between verification and CAS.
type Step<T> = Generator<(resume: () => void) => void, T>
function* ask<T>(request: IDBRequest<T>): Step<T> {
  yield (resume) => {
    request.onsuccess = resume
  }
  return request.result
}
export async function transact<T>(
  signal: AbortSignal,
  write: boolean,
  work: (tx: IDBTransaction) => Step<T>,
) {
  const db = await open(signal)
  try {
    signal.throwIfAborted()
    const tx = db.transaction(stores, write ? 'readwrite' : 'readonly', { durability: 'strict' })
    return await new Promise<T>((resolve, reject) => {
      let result: T, failure: unknown
      const clear = () => signal.removeEventListener('abort', cancel)
      const abort = (error: unknown) => {
        failure ??= error
        try {
          tx.abort()
        } catch {
          /* The terminal event decides a late cancellation. */
        }
      }
      function cancel() {
        abort(signal.reason)
        // A reader queued behind a writer has no possible commit.
        if (!write) reject(signal.reason)
      }
      signal.addEventListener('abort', cancel, { once: true })
      tx.oncomplete = () => {
        clear()
        resolve(result)
      }
      tx.onabort = () => {
        clear()
        reject(failure ?? tx.error ?? new DOMException('Rolled back', 'AbortError'))
      }
      tx.onerror = (e) => abort((e.target as IDBRequest).error)
      const steps = work(tx)
      function resume() {
        try {
          signal.throwIfAborted()
          const next = steps.next()
          if (next.done) result = next.value
          else next.value(resume)
        } catch (error) {
          abort(error)
        }
      }
      resume()
    })
  } finally {
    db.close()
  }
}

export function counters() {
  return {
    headBytes: 0,
    tableBytes: 0,
    partBytes: 0,
    partReads: 0,
    partWrites: 0,
    maxPart: 0,
    commits: 0,
  }
}
type Metrics = ReturnType<typeof counters>
function version(s: Selection) {
  return [s.header.mode, s.header.revision, s.root]
}
function part(s: SlotHeader, i: number) {
  return [s.mode, s.revision, i]
}

export function* latest(tx: IDBTransaction, mode: Mode, metrics: Metrics): Step<Selection> {
  check(['sol', 'sandbox', 'unknown'].includes(mode))
  const head = yield* ask(tx.objectStore('heads').openCursor(mode))
  const range = IDBKeyRange.bound([mode], [mode, []])
  const last = yield* ask(tx.objectStore('versions').openKeyCursor(range, 'prev'))
  if (!head) {
    check(!last)
    return Object.freeze({
      header: Object.freeze({ mode, revision: 0, seed: null, time: null }),
      root: '',
      bytes: 0,
      tableHash: '',
      count: 0,
    })
  }
  const raw: unknown = head.value
  const current = decodeHead(mode, raw)
  metrics.headBytes += (raw as string).length
  check(last && indexedDB.cmp(last.key, version(current)) === 0)
  // A second binding for the same revision must fail even if its digest
  // sorts below the published one. Count keys without reading the tables.
  const prefix = [mode, current.header.revision]
  const sameRevision = IDBKeyRange.bound(prefix, [...prefix, []])
  check((yield* ask(tx.objectStore('versions').count(sameRevision))) === 1)
  return current
}

export function match(a: Selection, b: Selection) {
  const x = a.header,
    y = b.header
  if (
    a.root !== b.root ||
    x.mode !== y.mode ||
    x.revision !== y.revision ||
    !Object.is(x.seed, y.seed) ||
    !Object.is(x.time, y.time) ||
    a.bytes !== b.bytes ||
    a.tableHash !== b.tableHash ||
    a.count !== b.count
  )
    throw Error('Stale archive selection')
}

function bytes(input: unknown, size: number, metrics: Metrics): Uint8Array<ArrayBuffer> {
  check(
    input instanceof Uint8Array &&
      input.buffer instanceof ArrayBuffer &&
      input.byteLength === size &&
      input.buffer.byteLength === size &&
      size > 0 &&
      size <= partLimit,
  )
  metrics.partBytes += size
  metrics.partReads++
  metrics.maxPart = Math.max(metrics.maxPart, size)
  return new Uint8Array(input.buffer)
}

export function* scan(
  tx: IDBTransaction,
  s: Selection,
  metrics: Metrics,
  consume?: (b: Uint8Array<ArrayBuffer>) => void,
): Step<void> {
  const raw: unknown = yield* ask(tx.objectStore('versions').get(version(s)))
  const table = decodeTable(s, raw)
  metrics.tableBytes += (raw as string).length
  const parts = tx.objectStore('parts')
  for (const [i, [size, hash]] of table.entries()) {
    const value = bytes(yield* ask(parts.get(part(s.header, i))), size, metrics)
    check(digest(value) === hash)
    consume?.(value)
    structuredClone(null, { transfer: [value.buffer] })
  }
}

export function* publish(
  tx: IDBTransaction,
  previous: Selection,
  record: FlightRecord,
  metrics: Metrics,
): Step<Selection> {
  const { mode, revision } = previous.header
  const current = yield* latest(tx, mode, metrics)
  match(current, previous)
  if (revision) yield* scan(tx, current, metrics)
  const { time, journal } = record.voyage.snapshot
  const header = { mode, revision: revision + 1, seed: journal.seed, time }
  const parts = tx.objectStore('parts')
  const table: Entry[] = []
  let total = 0
  for (const piece of pieces(header, record)) {
    total += piece.length
    check(piece.length > 0 && piece.length <= partLimit && total <= limit)
    const key = part(header, table.length)
    const hash = digest(piece)
    yield* ask(parts.add(piece, key))
    metrics.partWrites++
    const actual = bytes(yield* ask(parts.get(key)), piece.length, metrics)
    check(piece.every((b, i) => actual[i] === b))
    table.push([piece.length, hash])
    structuredClone(null, { transfer: [actual.buffer, piece.buffer] })
  }
  const encoded = JSON.stringify(table)
  const raw = headText(header, total, table.length, hashText(encoded))
  const next = decodeHead(mode, raw)
  yield* ask(tx.objectStore('versions').add(encoded, version(next)))
  yield* ask(tx.objectStore('heads').put(raw, mode))
  check((yield* ask(tx.objectStore('versions').get(version(next)))) === encoded)
  metrics.tableBytes += encoded.length
  match(next, yield* latest(tx, mode, metrics))
  return next
}
