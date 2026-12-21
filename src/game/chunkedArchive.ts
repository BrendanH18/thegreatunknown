import type { Authority, FlightRecord, Mode } from '../core/contracts'
import { latestFlightVersion } from '../core/cloudProtocol'
import { assembler, authorize, check, pieces, type Selection } from './chunkedCodec'
import { counters, latest, match, publish, scan, transact } from './chunkedStorage'
import { currentRecord } from './flightRecord'

// Private protocol. Inspect is a choice, audit establishes byte integrity,
// and only restore or a committed write authorizes replacement of that root.
export function createChunkedArchive() {
  const lifetime = new AbortController()
  const verified = new Map<Mode, Selection>()
  const issued = new WeakSet<Selection>()
  const metrics = counters()
  let busy = false

  async function run<T>(caller: AbortSignal, work: (signal: AbortSignal) => Promise<T>) {
    const page = new AbortController()
    const signal = AbortSignal.any([caller, lifetime.signal, page.signal])
    signal.throwIfAborted()
    if (busy) throw Error('Archive busy')
    busy = true
    function hide() {
      page.abort()
    }
    function visibility() {
      if (document.hidden) hide()
    }
    try {
      document.addEventListener('visibilitychange', visibility)
      window.addEventListener('pagehide', hide)
      visibility()
      signal.throwIfAborted()
      return await work(signal)
    } finally {
      busy = false
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', hide)
    }
  }
  function accept(s: Selection) {
    issued.add(s)
    if (!lifetime.signal.aborted) verified.set(s.header.mode, s)
    return s
  }
  function load<T>(
    s: Selection,
    signal: AbortSignal,
    build: () => { append: (value: Uint8Array<ArrayBuffer>) => void; finish: () => T },
  ) {
    check(issued.has(s) && s.count)
    return transact(signal, false, function* (tx) {
      match(s, yield* latest(tx, s.header.mode, metrics))
      // Only allocate the builder after every length, ordinal and digest
      // passes. Both passes share one immutable read snapshot.
      yield* scan(tx, s, metrics)
      const builder = build()
      yield* scan(tx, s, metrics, builder.append)
      return builder.finish()
    })
  }

  return {
    inspect: (mode: Mode, caller: AbortSignal) =>
      run(caller, async (signal) => {
        const s = await transact(signal, false, (tx) => latest(tx, mode, metrics))
        signal.throwIfAborted()
        const prior = verified.get(mode)
        if (prior && s.header.revision <= prior.header.revision) match(s, prior)
        issued.add(s)
        return s
      }),
    audit: (s: Selection, caller: AbortSignal) =>
      run(caller, async (signal) => {
        check(issued.has(s) && s.count)
        await transact(signal, false, function* (tx) {
          match(s, yield* latest(tx, s.header.mode, metrics))
          yield* scan(tx, s, metrics)
        })
        signal.throwIfAborted()
        return s.bytes
      }),
    exportCopy: (s: Selection, caller: AbortSignal) =>
      run(caller, async (signal) => {
        const copy = await load(s, signal, () => {
          const parts: Blob[] = []
          return {
            append: (b) => parts.push(new Blob([b])),
            finish: () => new Blob(parts, { type: 'application/json' }),
          }
        })
        signal.throwIfAborted()
        return copy
      }),
    restore: (s: Selection, authority: Authority, caller: AbortSignal) =>
      run(caller, async (signal) => {
        const { header } = s
        check(header.mode === authority.mode && header.seed === authority.seed)
        const input = await load(s, signal, () => {
          const graph = assembler()
          return { append: graph.append, finish: () => graph.finish(header) }
        })
        signal.throwIfAborted()
        const record = await authorize(header.mode, input, authority, signal)
        // Authority lookups may span many tasks. Compare the actual bytes
        // again, including signed zero and order, before releasing a graph.
        await transact(signal, false, function* (tx) {
          match(s, yield* latest(tx, header.mode, metrics))
          const expected = pieces(header, record)
          yield* scan(tx, s, metrics, (b) => {
            const next = expected.next()
            check(
              !next.done &&
                next.value.length === b.length &&
                b.every((v, i) => next.value![i] === v),
            )
          })
          check(expected.next().done)
        })
        signal.throwIfAborted()
        accept(s)
        return record.version === latestFlightVersion
          ? record
          : Object.freeze(currentRecord(record))
      }),
    write: (s: Selection, input: FlightRecord, authority: Authority, caller: AbortSignal) =>
      run(caller, async (signal) => {
        check(issued.has(s) && s.header.revision < Number.MAX_SAFE_INTEGER)
        if (s.count) {
          const known = verified.get(s.header.mode)
          if (!known) throw Error('Restore the previous voyage first')
          match(known, s)
        }
        // C707 captures synchronously, before the first async lookup.
        const record = await authorize(s.header.mode, input, authority, signal)
        const committed = await transact(signal, true, (tx) => publish(tx, s, record, metrics))
        // Terminal completion wins a late cancellation.
        metrics.commits++
        return accept(committed)
      }),
    stats: () => ({ ...metrics, busy, proofs: verified.size, disposed: lifetime.signal.aborted }),
    dispose: () => {
      lifetime.abort()
      verified.clear()
    },
  }
}
