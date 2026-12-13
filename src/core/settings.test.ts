import { afterEach, expect, it, vi } from 'vitest'
import type { Binding } from './contracts'
import { defaultSettings, readSettings, writeSettings } from './index'
import { keyMap, resolveBindings } from './settings'

afterEach(() => vi.unstubAllGlobals())

it('uses fresh defaults without opening storage', () => {
  const read = vi.fn()
  vi.stubGlobal('localStorage', { getItem: read })
  defaultSettings().bindings.pitchUp = 'KeyS'
  expect(defaultSettings().bindings.pitchUp).toBe('KeyW')
  expect(read).not.toHaveBeenCalled()
})

it('swaps either side of every pair and round trips the entire permutation', () => {
  const defaults = defaultSettings().bindings
  const names = Object.keys(defaults) as Binding[]
  expect(names).toHaveLength(32)
  for (const name of names) {
    for (const other of names) {
      const changed = { ...defaults, [name]: defaults[other] }
      const resolved = resolveBindings(changed)
      expect(resolved[name]).toBe(defaults[other])
      expect(resolved[other]).toBe(defaults[name])
      expect(keyMap(resolved).size).toBe(names.length)
      expect(resolveBindings(resolved)).toEqual(resolved)
    }
  }
})

it('closes cycles and rejects unknown actions and codes even in corrupt storage', () => {
  const bindings = JSON.parse(
    '{"scan":"KeyW","pitchUp":"KeyQ","rollLeft":"KeyF","cut":"Tab","__proto__":"KeyS","debug":1}',
  )
  expect(resolveBindings(bindings)).toEqual({
    ...defaultSettings().bindings,
    scan: 'KeyW',
    pitchUp: 'KeyQ',
    rollLeft: 'KeyF',
  })
  expect(keyMap({ scan: 'KeyW', thrust: 'KeyW' }).size).toBe(32)
  expect(keyMap({ pause: 'KeyW' }).get('Escape')).toBe('pitchUp')
})

it('sanitizes each field, drops extra data and isolates player settings', () => {
  const entries = new Map([['save', 'untouched']])
  vi.stubGlobal('localStorage', {
    getItem: entries.get.bind(entries),
    setItem: entries.set.bind(entries),
  })
  const settings = defaultSettings()
  const valid = {
    ...settings,
    preset: 'ultra' as const,
    palette: 'colorblind' as const,
    reducedMotion: true,
    subtitles: false,
  }
  expect(writeSettings({ ...valid, scale: -1, fov: 200, volume: -1 })).toBe(true)
  expect(readSettings()).toEqual({ ...valid, scale: 0.5, fov: 120, volume: 0 })
  expect(entries.get('save')).toBe('untouched')
  expect(entries.size).toBe(2)
  const key = 'thegreatunknown.settings.v1'
  const raw =
    '{"scale":99,"volume":2,"fov":1,"subtitles":"false","palette":true,"preset":"max","extra":1}'
  entries.set(key, raw)
  expect(readSettings()).toEqual({ ...settings, scale: 2, volume: 1, fov: 30 })
  expect(writeSettings({ ...settings, scale: NaN, fov: Infinity, volume: -Infinity })).toBe(true)
  expect(readSettings()).toEqual(settings)
  for (const bad of ['{', 'null', '[]', '0', raw.padEnd(4097)]) {
    entries.set(key, bad)
    expect(readSettings()).toEqual(settings)
    expect(entries.get(key)).toBe(bad)
  }
})

it('returns defaults and reports failure when storage is unavailable', () => {
  vi.stubGlobal('localStorage', undefined)
  expect(readSettings()).toEqual(defaultSettings())
  expect(writeSettings(defaultSettings())).toBe(false)
})
