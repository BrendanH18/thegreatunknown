import { afterEach, expect, it, vi } from 'vitest'
import type { Binding } from './contracts'
import { defaultSettings, readSettings, writeSettings } from './index'
import { keyMap, mergeSettings, resolveBindings } from './settings'

afterEach(() => vi.unstubAllGlobals())

it('uses fresh defaults without opening storage', () => {
  const read = vi.fn()
  vi.stubGlobal('localStorage', { getItem: read })
  defaultSettings().bindings.pitchUp = 'KeyS'
  expect(defaultSettings().bindings.pitchUp).toBe('KeyW')
  expect(defaultSettings().fov).toBe(51)
  expect(read).not.toHaveBeenCalled()
})

it('distinguishes a missing FOV from an explicit previous default', () => {
  let raw = '{"preset":"medium"}'
  vi.stubGlobal('localStorage', { getItem: () => raw })
  expect(readSettings().fov).toBe(51)
  raw = '{"fov":60}'
  expect(readSettings().fov).toBe(60)
})

it('applies a stale edit to the latest preferences and swaps back only the changed keys', () => {
  const before = defaultSettings()
  before.bindings = resolveBindings({ pitchUp: 'KeyS' })
  const stored = {
    ...before,
    palette: 'colorblind',
    reducedMotion: true,
    bindings: resolveBindings({ ...before.bindings, scan: 'KeyC' }),
  }
  let raw = JSON.stringify(stored)
  vi.stubGlobal('localStorage', { getItem: () => raw })
  const after = { ...defaultSettings(), subtitles: false }
  expect(mergeSettings(before, after)).toEqual({
    ...stored,
    subtitles: false,
    bindings: resolveBindings({ scan: 'KeyC' }),
  })
  raw = '{'
  expect(mergeSettings(before, after)).toEqual(after)
  vi.stubGlobal('localStorage', undefined)
  expect(mergeSettings(before, after)).toEqual(after)
})

it('swaps either side of every pair and round trips the entire permutation', () => {
  const defaults = defaultSettings().bindings
  const names = Object.keys(defaults) as Binding[]
  expect(names).toHaveLength(34)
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
  expect(keyMap(resolveBindings({ scan: 'KeyW', thrust: 'KeyW' })).size).toBe(34)
  expect(keyMap(resolveBindings({ pause: 'KeyW' })).get('Escape')).toBe('pitchUp')
})

it('accepts a complete permutation and resolves duplicates in layout order', () => {
  const defaults = defaultSettings().bindings
  const names = Object.keys(defaults) as Binding[]
  const codes = Object.values(defaults)
  const rotated = Object.fromEntries(names.map((name, i) => [name, codes[(i + 7) % codes.length]]))
  expect(resolveBindings(rotated)).toEqual(rotated)
  for (const map of [
    { scan: 'KeyW', thrust: 'KeyW' },
    { thrust: 'KeyW', scan: 'KeyW' },
  ]) {
    expect(resolveBindings(map)).toEqual({
      ...defaults,
      pitchUp: 'Space',
      thrust: 'KeyF',
      scan: 'KeyW',
    })
  }
})

it('persists the same map on every submission regardless of previous writes', () => {
  let raw = ''
  const getItem = vi.fn(() => raw)
  vi.stubGlobal('localStorage', {
    getItem,
    setItem: (_key: string, value: string) => {
      raw = value
    },
  })
  const settings = defaultSettings()
  const defaults = settings.bindings
  const complete = { ...defaults, pitchUp: 'KeyS', pitchDown: 'KeyW', scan: 'KeyG', galaxy: 'KeyF' }
  const swapped = { ...complete, thrust: 'KeyG', scan: 'Space' }
  const duplicate = { ...defaults, thrust: 'KeyG' }
  const saved = { ...duplicate, galaxy: 'Space' }
  for (const [bindings, expected] of [
    [duplicate, saved],
    [complete, complete],
    [swapped, swapped],
    [{ thrust: 'KeyG' }, saved],
    [{}, defaults],
    [complete, complete],
    [duplicate, saved],
  ] as const) {
    settings.bindings = Object.freeze(bindings)
    for (const volume of [0.2, 0.2, 0.8]) {
      settings.volume = volume
      getItem.mockClear()
      expect(writeSettings(settings)).toBe(true)
      expect(getItem).not.toHaveBeenCalled()
      expect(JSON.parse(raw).bindings).toEqual(expected)
      expect(readSettings()).toEqual({ ...settings, bindings: expected })
    }
  }
  for (const bad of [null, undefined, 3, false, 'invalid', []]) {
    // @ts-expect-error Exercise invalid JavaScript callers at the storage boundary.
    expect(writeSettings(bad)).toBe(false)
  }
  expect(readSettings().bindings).toEqual(saved)
})

it('adds recenter and autopilot to profiles saved before those keys existed', () => {
  const { autopilot, recenter, ...older } = defaultSettings().bindings
  expect(autopilot).toBe('KeyY')
  expect(recenter).toBe('Digit0')
  const names = Object.keys(older) as (keyof typeof older)[]
  const codes = Object.values(older)
  // Every key moved, saved in full by a version with 32 actions.
  const rotated = Object.fromEntries(names.map((name, i) => [name, codes[(i + 5) % codes.length]]))
  let raw = ''
  vi.stubGlobal('localStorage', {
    getItem: () => raw,
    setItem: (_key: string, value: string) => {
      raw = value
    },
  })
  for (const bindings of [
    undefined,
    {},
    { scan: 'KeyG' },
    older,
    rotated,
    { ...rotated, autopilot },
  ]) {
    raw = JSON.stringify({ preset: 'low', volume: 0.2, bindings })
    const settings = readSettings()
    expect(settings).toMatchObject({ preset: 'low', volume: 0.2 })
    expect(settings.bindings).toMatchObject(bindings ?? {})
    expect(settings.bindings).toMatchObject({ autopilot, recenter })
    expect(new Set(Object.values(settings.bindings)).size).toBe(34)
    expect(writeSettings(settings)).toBe(true)
    expect(readSettings()).toEqual(settings)
  }
})

it('moves the autopilot aside when a stored layout already uses its key', () => {
  const { autopilot, ...older } = defaultSettings().bindings
  for (const name of Object.keys(older) as (keyof typeof older)[]) {
    for (const stored of [{ [name]: autopilot }, { ...older, [name]: autopilot }]) {
      const resolved = resolveBindings(stored)
      expect(resolved).toEqual({ ...older, [name]: autopilot, autopilot: older[name] })
      expect(keyMap(resolved).size).toBe(34)
      expect(resolveBindings(resolved)).toEqual(resolved)
    }
  }
  // Two actions on the same key: the later one keeps it, as for any other duplicate.
  const twice = resolveBindings({ pitchUp: 'KeyY', scan: 'KeyY' })
  expect(twice).toMatchObject({ scan: 'KeyY', pitchUp: 'KeyF', autopilot: 'KeyW' })
  expect(keyMap(twice).size).toBe(34)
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
