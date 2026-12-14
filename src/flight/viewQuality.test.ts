import { expect, it } from 'vitest'
import { defaultSettings } from '../core'
import { createQuality } from './viewQuality'

it('preserves requested quality across a compact session', () => {
  const settings = defaultSettings()
  const quality = createQuality(settings, true, 8192)
  expect(quality.active()).toBe('low')
  expect(quality.notice()).toContain('Low active')
  settings.subtitles = false
  expect(settings.preset).toBe('high')
  settings.preset = 'ultra'
  expect(quality.active()).toBe('low')
  expect(createQuality(settings, false, 8192).active()).toBe('ultra')
  settings.preset = 'low'
  expect(quality.notice()).toBe('')
})

it('does not request 8K maps beyond hardware limits', () => {
  const settings = defaultSettings()
  for (const maximum of [0, 4096, 8191, NaN]) {
    const quality = createQuality(settings, false, maximum)
    expect(quality.active()).toBe('medium')
    expect(quality.notice()).toContain('Medium active')
    expect(settings.preset).toBe('high')
  }
  expect(createQuality(settings, false, 8192).active()).toBe('high')
  expect(() => createQuality(settings, false, 2048)).toThrow('Texture size')
})

it('reports real resolution and filtering without changing stored choices', () => {
  const settings = defaultSettings()
  const quality = createQuality(settings, true, 8192)
  quality.applied({
    sizeFallback: 'budget',
    aaFallback: 'device',
    width: 1503,
    height: 2005,
    antiAliasing: 'edge filter',
  })
  expect(quality.notice()).toContain('Low active')
  expect(quality.notice()).toContain('1503×2005 (memory limit) · edge filter (device limit)')
  settings.preset = 'low'
  expect(quality.notice()).not.toContain('Your preset is kept')
  quality.applied({ sizeFallback: 'none', aaFallback: 'none' })
  expect(quality.notice()).toBe('')
  expect(settings.scale).toBe(1)
})
