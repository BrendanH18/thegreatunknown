/** The network failed or went quiet. The pilot can act on this one. */
export class ConnectionError extends Error {
  override name = 'ConnectionError'
  constructor() {
    super('The connection stopped responding')
  }
}

export type StallLimit = ReturnType<typeof stallLimit>

/** Abort after `ms` without progress. A slow transfer that still delivers
 * bytes can take as long as it needs. Share one limit between transfers
 * that share a connection, so none is judged while it waits its turn. */
export function stallLimit(ms: number) {
  const life = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  let closed = false
  /** Restart the wait. Add `extra` for a step that cannot report progress. */
  function touch(extra = 0) {
    if (closed || life.signal.aborted) return
    clearTimeout(timer)
    timer = setTimeout(() => life.abort(new ConnectionError()), ms + extra)
  }
  touch()
  return {
    signal: life.signal,
    touch,
    /** Name the cause of a failed download. Browsers differ in what an
     * aborted request reports, and call a lost connection a TypeError. */
    reason: (error: unknown): unknown =>
      life.signal.aborted || error instanceof TypeError ? new ConnectionError() : error,
    clear() {
      closed = true
      clearTimeout(timer)
    },
  }
}
