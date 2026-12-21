type SurfaceModule =
  'flightTerrain' | 'landingView' | 'rapier' | 'landing' | 'portTools' | 'missionTools'
declare const __STANDALONE_FLIGHT__: boolean

// Some browsers retain a failed module load for the lifetime of this
// document. Keep the normal split import and its dependency preloads on
// first use. Retry the same build's module under a fresh URL after failure.
export function surfaceModule<T>(name: SurfaceModule, load: () => Promise<T>) {
  // Earth Return's standalone programs include their dependencies inline.
  if (typeof __STANDALONE_FLIGHT__ !== 'undefined' && __STANDALONE_FLIGHT__) return load
  let attempt = 0
  let shared: Promise<T> | undefined
  return () => {
    if (shared) return shared
    const file =
      attempt &&
      globalThis.document?.querySelector?.<HTMLMetaElement>(
        'meta[name="flight-module-' + name + '"]',
      )?.content
    const retry = file && new RegExp('^/assets/' + name + '-[\\w-]{8}\\.js$').test(file)
    const pending: Promise<T> = retry
      ? import(/* @vite-ignore */ file + '?retry=' + attempt)
      : load()
    shared = pending.catch((error) => {
      attempt++
      shared = undefined
      throw error
    })
    return shared
  }
}
