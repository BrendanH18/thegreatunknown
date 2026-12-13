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
  settings: 'Comma',
  pause: 'Escape',
  debug: 'Backquote',
  slower: 'BracketLeft',
  faster: 'BracketRight',
  execute: 'Enter',
  collect: 'KeyC',
  capture: 'KeyB',
}

const actions = Object.keys(layout) as Binding[]
const storageKey = 'thegreatunknown.settings.v1'

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Compare against the original permutation throughout. An unchanged field
// in a copied layout must never undo a swap made by the field being edited.
export function resolveBindings(value: unknown, previous = layout) {
  if (!record(value) || !Object.keys(value).length) return { ...layout }
  const result = { ...previous }
  for (const action of actions) {
    if (!Object.hasOwn(value, action)) continue
    const code = value[action]
    if (code === previous[action]) continue
    const owner = actions.find((key) => result[key] === code)
    if (owner) [result[action], result[owner]] = [result[owner], result[action]]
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
    fov: 60,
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

function validate(value: unknown, previous = layout) {
  const result = defaultSettings()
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
  result.bindings = resolveBindings(value.bindings, previous)
  return result
}

export function readSettings(): Settings {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw && raw.length <= 4096) return validate(JSON.parse(raw))
  } catch {
    // Optional storage may be blocked, unavailable or malformed.
  }
  return defaultSettings()
}

export function writeSettings(settings: Settings): boolean {
  try {
    if (!record(settings)) return false
    const previous = resolveBindings(readSettings().bindings)
    localStorage.setItem(storageKey, JSON.stringify(validate(settings, previous)))
    return true
  } catch {
    return false
  }
}
