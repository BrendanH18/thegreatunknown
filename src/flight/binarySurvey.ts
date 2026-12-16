import type { Star, Voyage } from '../core/contracts'

// Nearest six signed cells from the opening survey first. If sparse,
// try a second stencil offset by one cell, outside the 100 ly catalogue.
const fallback: readonly [number, number, number][] = [
  [11, 0, 1],
  [1, 11, 0],
  [0, 1, 11],
  [-12, 0, -1],
  [-1, -12, 0],
  [0, -1, -12],
]

export async function binarySurvey(
  voyage: Voyage,
  nearby: readonly (readonly Star[])[],
  signal: AbortSignal,
) {
  const pairs: Star[] = []
  // Cell results are authenticated and already in slot order. Form at
  // most eight eligible disks per cell, without keeping a system index.
  for (let i = 0; i < 6 + fallback.length; i++) {
    signal.throwIfAborted()
    const rows = i < 6 ? nearby[i]! : await voyage.cell(...fallback[i - 6]!)
    signal.throwIfAborted()
    let tried = 0
    for (const star of rows) {
      if (
        !star.id.startsWith('gen/') ||
        star.id === voyage.home.id ||
        !/^[FGKM] V$/.test(star.spectralClass)
      )
        continue
      const system = voyage.system(star)
      const companion = system.companions[0]
      const body = system.bodies.at(-1)
      if (
        system.star.id === star.id &&
        system.companions.length === 1 &&
        companion?.id === star.id + '/binary/b' &&
        body?.id === companion.id &&
        body.kind === 'star' &&
        body.parentId === star.id &&
        body.orbit
      ) {
        pairs.push(star)
        if (pairs.length === 8) return pairs
      }
      if (++tried === 8) break
    }
    // Cached cells can finish entirely in microtasks. Let a new selection
    // or close interrupt the search before the next batch of formations.
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
  }
  signal.throwIfAborted()
  return pairs
}
