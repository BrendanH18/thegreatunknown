// A burst of map edits or Observatory visits can use the same sky.
// Keep one cancellable deadline per owner, with no per-frame checks.
const idleMs = 5 * 60_000

export function skyRetention(release: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined

  function cancel() {
    clearTimeout(timer)
    timer = undefined
  }

  function expire() {
    timer = undefined
    release()
  }

  function schedule() {
    cancel()
    timer = setTimeout(expire, idleMs)
  }

  return { schedule, cancel }
}
