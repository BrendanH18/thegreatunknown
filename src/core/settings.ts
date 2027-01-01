import type { Binding, Settings } from './contracts'

const layout: Record<Binding, string> = {
  pitchUp: 'KeyW',
  pitchDown: 'KeyS',
  yawLeft: 'KeyA',
  yawRight: 'KeyD',
  rollLeft: 'KeyQ',
  rollRight: 'KeyE',
  strafeLeft: 'KeyJ',
  strafeRight: 'KeyL',
  liftUp: 'KeyI',
  liftDown: 'KeyK',
  forward: 'KeyU',
  backward: 'KeyO',
  thrust: 'Space',
  cut: 'KeyX',
  holdManual: 'KeyH',
  holdDamp: 'KeyZ',
  holdPrograde: 'KeyP',
  holdRetrograde: 'KeyR',
  holdTarget: 'KeyT',
  scan: 'KeyF',
  orbit: 'KeyM',
  system: 'KeyN',
  galaxy: 'KeyG',
  view: 'KeyV',
  recenter: 'Digit0',
  settings: 'Comma',
  pause: 'Escape',
  debug: 'Backquote',
  slower: 'BracketLeft',
  faster: 'BracketRight',
  execute: 'Enter',
  collect: 'KeyC',
  capture: 'KeyB',
  autopilot: 'KeyY',
}

const actions = Object.keys(layout) as Binding[]
const storageKey = 'thegreatunknown.settings.v1'

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function assignKey(result: Record<Binding, string>, action: Binding, code: unknown) {
  const owner = actions.find((key) => result[key] === code)
  if (owner) [result[action], result[owner]] = [result[owner], result[action]]
}

// Every submission starts from defaults. In a permutation each requested
// code has a unique destination, so later swaps cannot disturb it. For
// duplicates the last nondefault request in layout order owns the code.
export function resolveBindings(value: unknown) {
  const result = { ...layout }
  if (!record(value)) return result
  for (const action of actions) {
    if (!Object.hasOwn(value, action)) continue
    const code = value[action]
    if (code === layout[action]) continue
    assignKey(result, action, code)
  }
  return result
}

export function keyMap(resolved: Record<Binding, string>) {
  return new Map(actions.map((key) => [resolved[key], key]))
}

export function defaultSettings(): Settings {
  return {
    preset: 'high',
    scale: 1,
    fov: 51,
    reducedMotion: false,
    palette: 'standard',
    subtitles: true,
    volume: 0.7,
    bindings: { ...layout },
  }
}

function limit(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback
}

function validate(value: unknown, reduceMotion = false) {
  const result = defaultSettings()
  result.reducedMotion = reduceMotion
  if (!record(value)) return result
  const { preset, palette, reducedMotion, subtitles } = value
  if (preset === 'low' || preset === 'medium' || preset === 'high' || preset === 'ultra')
    result.preset = preset
  if (palette === 'standard' || palette === 'colorblind') result.palette = palette
  if (typeof reducedMotion === 'boolean') result.reducedMotion = reducedMotion
  if (typeof subtitles === 'boolean') result.subtitles = subtitles
  result.scale = limit(value.scale, 0.5, 2, result.scale)
  result.fov = limit(value.fov, 30, 120, result.fov)
  result.volume = limit(value.volume, 0, 1, result.volume)
  result.bindings = resolveBindings(value.bindings)
  return result
}

function prefersReducedMotion() {
  // Use the platform choice on first flight and with older profiles.
  // An explicit pilot choice, including false, always takes precedence.
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

export function storedSettings() {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw && raw.length <= 4096) {
      const value: unknown = JSON.parse(raw)
      if (record(value)) return validate(value, prefersReducedMotion())
    }
  } catch {
    // Optional storage may be blocked, unavailable or malformed.
  }
}

export function readSettings(): Settings {
  return storedSettings() ?? validate(null, prefersReducedMotion())
}

// The editor submits the entire keyboard layout for a single swap. Apply
// only the changed keys to the newest permutation, including swaps back to
// defaults. A missed or delayed storage event must not undo another edit.
export function mergeSettings(
  before: Settings,
  after: Settings,
  latest = storedSettings(),
): Settings {
  if (!latest) return after
  const updated = { ...latest }
  for (const field of Object.keys(latest) as (keyof Settings)[]) {
    if (field !== 'bindings' && before[field] !== after[field])
      Object.assign(updated, { [field]: after[field] })
  }
  const bindings = { ...layout, ...latest.bindings }
  for (const action of actions)
    if (before.bindings[action] !== after.bindings[action])
      assignKey(bindings, action, after.bindings[action])
  return { ...updated, bindings }
}

export function watchSettings(apply: (settings: Settings) => void, signal: AbortSignal) {
  window.addEventListener(
    'storage',
    (event) => {
      if (event.key !== storageKey) return
      const latest = storedSettings()
      if (latest) apply(latest)
    },
    { signal },
  )
}

export function writeSettings(settings: Settings): boolean {
  try {
    if (!record(settings)) return false
    localStorage.setItem(storageKey, JSON.stringify(validate(settings)))
    return true
  } catch {
    return false
  }
}
