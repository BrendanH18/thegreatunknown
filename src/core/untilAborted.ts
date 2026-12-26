/** Settle with the work, or reject at once when the signal aborts. The listener
 * precedes the work and never outlives it. A late failure stays observed. */
export async function untilAborted<T>(signal: AbortSignal, work: () => Promise<T>) {
  let abort!: () => void
  const stopped = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
  })
  try {
    return await Promise.race([work(), stopped])
  } finally {
    signal.removeEventListener('abort', abort)
  }
}
