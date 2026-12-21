import { afterEach, expect, test, vi } from 'vitest'
import type { FlightPlayer } from '../src/cloud/player'
import type { FlightRecord, Progression } from '../src/core/contracts'
import { isPreview } from '../src/core/cloudProtocol'
import { recentFlights, type OpeningChoice } from '../src/flight/continueFlight'
import { flightProgress } from '../src/flight/flightProgress'
import type { Ticks } from '../src/flight/ticks'
import type { trackFlight } from '../src/flight/journeyRecord'
import { saveDescription } from '../src/ui/saveDescription'

test('save descriptions use the local calendar and omit invalid or unavailable details', () => {
  const now = new Date(2026, 11, 21, 19, 35)
  const today = new Date(2026, 11, 21, 14, 20).getTime()
  const preview = { location: 'Moon orbit', surveyed: 1 }
  expect(saveDescription({ preview, savedAt: today }, now)).toBe(
    'Moon orbit · 1 world surveyed · Saved today at 14:20',
  )
  expect(
    saveDescription({ preview: { ...preview, surveyed: 3 }, savedAt: today - 86400000 }, now),
  ).toMatch(/^Moon orbit · 3 worlds surveyed · Saved .*2026 at 14:20$/)
  expect(saveDescription({ savedAt: today }, now)).toBe('Saved today at 14:20')
  expect(saveDescription({ savedAt: -1 }, now)).toBe('Save date unavailable')
  for (const bad of [
    null,
    {},
    { ...preview, location: 'x'.repeat(97) },
    { ...preview, location: '<img>' },
    { ...preview, surveyed: 0.5 },
    { ...preview, surveyed: -1 },
  ])
    expect(isPreview(bad)).toBe(false)
})

test('resume a unique most recent device save and offer a choice for ambiguous dates, cloud or recovery', () => {
  const device: OpeningChoice = { mode: 'sol', source: 'device', load: vi.fn() }
  const later: OpeningChoice = { ...device, mode: 'unknown', savedAt: 200 }
  const older: OpeningChoice = { ...device, mode: 'sandbox', savedAt: 100 }
  expect(recentFlights([])).toBeUndefined()
  expect(recentFlights([device])).toBe(device)
  expect(recentFlights([older, later])).toBe(later)
  expect(recentFlights([device, older, later])).toBeUndefined()
  expect(recentFlights([device, { ...device, mode: 'sandbox' }])).toBeUndefined()
  expect(recentFlights([later, { ...older, savedAt: later.savedAt! }])).toBeUndefined()
  expect(recentFlights([later, { ...older, source: 'autosave' }])).toBeUndefined()
  expect(recentFlights([{ ...later, source: 'cloud' }])).toBeUndefined()
  expect(recentFlights([{ ...later, source: 'cloud' }, older])).toBeUndefined()
})

afterEach(() => vi.unstubAllGlobals())

function setup(hovering = false) {
  const doc = Object.assign(new EventTarget(), { hidden: false })
  const win = new EventTarget()
  vi.stubGlobal('document', doc)
  vi.stubGlobal('window', win)
  const ticks = {
    ship: { landed: false, fuel: 100, hold: 'damp' },
    nav: { target: 'earth', warp: 1, nodes: [] },
    ports: { log: {} },
    missions: { revision: 0 },
    landing: { hovering, field: { samples: [] } },
  }
  const journal = { discoveries: [], sampled: [], visited: [], upgrades: [] }
  const voyage = {} as FlightRecord
  const snapshot = vi.fn(() => voyage)
  const autosave = {
    reserved: false,
    prepare: vi.fn(),
    write: vi.fn().mockResolvedValue(true),
    clear: vi.fn().mockResolvedValue(undefined),
  }
  const player = { autosave, current: vi.fn(() => true), leaving: vi.fn(() => false) }
  const failed = vi.fn()
  const progress = flightProgress(
    player as unknown as FlightPlayer,
    ticks as unknown as Ticks,
    { journal } as unknown as Progression,
    { snapshot } as unknown as ReturnType<typeof trackFlight>,
    failed,
    false,
  )
  const warn = () => {
    const event = new Event('beforeunload', { cancelable: true })
    Object.defineProperty(event, 'returnValue', { writable: true })
    return !win.dispatchEvent(event)
  }
  const hide = () => {
    doc.hidden = true
    doc.dispatchEvent(new Event('visibilitychange'))
  }
  return { progress, ticks, journal, autosave, snapshot, player, failed, warn, hide }
}

test('only committed changes arm the warning, and a manual save disarms it', async () => {
  const { progress, ticks, autosave, player, warn, hide } = setup()
  progress.observe()
  hide()
  expect(warn()).toBe(false)
  expect(autosave.write).not.toHaveBeenCalled()
  ticks.ship.fuel--
  progress.observe()
  expect(autosave.prepare).toHaveBeenCalledOnce()
  expect(autosave.write).not.toHaveBeenCalled()
  hide()
  expect(autosave.write).toHaveBeenCalledOnce()
  expect(warn()).toBe(true)
  player.leaving.mockReturnValueOnce(true)
  expect(warn()).toBe(false)
  expect(warn()).toBe(true)
  await progress.saved()
  progress.observe()
  expect(autosave.clear).toHaveBeenCalledOnce()
  expect(warn()).toBe(false)
  ticks.nav.target = 'moon'
  progress.observe()
  expect(warn()).toBe(true)
  progress.dispose()
  expect(warn()).toBe(false)
})

test('a fresh approach stays clean until the pilot leaves the starting hover', () => {
  const { ticks, progress, warn, hide, autosave } = setup(true)
  ticks.ship.hold = 'target'
  ticks.ship.fuel--
  progress.observe()
  hide()
  expect(warn()).toBe(false)
  expect(autosave.write).not.toHaveBeenCalled()
  ticks.landing.hovering = false
  progress.observe()
  expect(warn()).toBe(true)
  progress.dispose()
})

test('a scan, stable landing, docking or mission writes once, and an unsafe snapshot or different pilot cannot replace it', () => {
  const { progress, ticks, journal, autosave, snapshot, player, hide } = setup()
  journal.discoveries = []
  progress.observe()
  ticks.ship.landed = true
  progress.observe()
  ticks.ports.log = {}
  progress.observe()
  ticks.missions.revision++
  progress.observe()
  progress.observe()
  expect(autosave.write).toHaveBeenCalledTimes(4)
  snapshot.mockImplementationOnce(() => {
    throw Error('Flight has ended')
  })
  hide()
  player.current.mockReturnValue(false)
  hide()
  expect(autosave.write).toHaveBeenCalledTimes(4)
  progress.dispose()
})

test('a link that skipped recovery still warns, then checkpoints new progress after a manual save', async () => {
  const { progress, ticks, autosave, snapshot, warn, hide } = setup()
  autosave.reserved = true
  ticks.ship.landed = true
  progress.observe()
  hide()
  expect(warn()).toBe(true)
  expect(autosave.prepare).not.toHaveBeenCalled()
  expect(snapshot).not.toHaveBeenCalled()
  await progress.saved()
  expect(warn()).toBe(false)
  autosave.reserved = false
  ticks.ship.landed = false
  progress.observe()
  expect(autosave.write).toHaveBeenCalledOnce()
  progress.dispose()
})

test('a failed write leaves the flight dirty and warns once, even after repeated attempts', async () => {
  const { progress, ticks, autosave, failed, warn, hide } = setup()
  autosave.write.mockRejectedValue(Error('quota'))
  ticks.nav.target = 'mars'
  progress.observe()
  hide()
  hide()
  await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce())
  expect(warn()).toBe(true)
  expect(progress.stats()).toMatchObject({ unsaved: true, checkpoints: 0 })
  progress.dispose()
})
