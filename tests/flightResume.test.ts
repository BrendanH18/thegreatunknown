import { afterEach, expect, test, vi } from 'vitest'
import type { FlightPlayer } from '../src/cloud/player'
import type { FlightRecord, Mode, Progression, SlotHeader } from '../src/core/contracts'
import type { FlightStart } from '../src/core/flightStart'
import { ArchiveConflict } from '../src/game/archiveStorage'
import * as storage from '../src/game/archiveStorage'
import { recoverySlot, type Autosave } from '../src/game/autosave'
import { BackupPreservationError } from '../src/game/archiveRecovery'
import { isPreview } from '../src/core/cloudProtocol'
import { continueFlight, recentFlights, type OpeningChoice } from '../src/flight/continueFlight'
import { flightProgress } from '../src/flight/flightProgress'
import { journeyRecovery } from '../src/flight/journeyRecovery'
import type { Passage } from '../src/flight/journey'
import { connectJourney } from '../src/flight/journeyPanels'
import type { Ticks } from '../src/flight/ticks'
import type { trackFlight } from '../src/flight/journeyRecord'
import { createFlightEnd } from '../src/ui'
import { chooseFlight } from '../src/ui/chooseFlight'
import { choiceDescription, saveDescription } from '../src/ui/saveDescription'

vi.mock('../src/ui', () => ({ createFlightEnd: vi.fn() }))
vi.mock('../src/ui/chooseFlight', () => ({ chooseFlight: vi.fn() }))
vi.mock('../src/flight/journeyRecord', () => ({
  trackFlight: () => ({ observe() {}, dispose() {} }),
}))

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

test('only competing copies in the same minute show seconds, using the original save date', () => {
  const now = new Date(2026, 11, 21, 14, 20)
  const device = { savedAt: now.getTime() + 7000, seed: 0 }
  const cloud = {
    savedAt: now.getTime() + 120000,
    sourceSavedAt: now.getTime() + 42000,
    seed: 4294967295,
  }
  expect(choiceDescription('unknown', device, [cloud], now)).toBe(
    'Saved today at 14:20:07 · Seed 0',
  )
  expect(choiceDescription('unknown', cloud, [device], now)).toBe(
    'Saved today at 14:20:42 · Seed 4294967295',
  )
  expect(choiceDescription('sol', device, [cloud], now)).toBe('Saved today at 14:20:07')
  expect(choiceDescription('sandbox', cloud, [], now)).toBe('Saved today at 14:20')
  const undated = { ...cloud, sourceSavedAt: null }
  expect(choiceDescription('unknown', undated, [device], now)).toBe(
    'Save date unavailable · Seed 4294967295',
  )
  const later = { savedAt: cloud.savedAt }
  expect(choiceDescription('unknown', device, [later, undated], now)).toBe(
    'Saved today at 14:20 · Seed 0',
  )
  for (const seed of [null, -1, 1.5, 0x100000000, NaN])
    expect(choiceDescription('unknown', { ...device, seed }, [], now)).toBe('Saved today at 14:20')
})

test('transfer and history flag clock skew only for a known original save date', () => {
  const now = new Date(2026, 11, 21, 14, 20)
  const close = now.getTime() + 60_000
  const cloud = { savedAt: close + 60_000, sourceSavedAt: close }
  expect(choiceDescription('sol', cloud, [], now)).toBe('Saved today at 14:21')
  expect(choiceDescription('sol', { ...cloud, sourceSavedAt: close + 1 }, [], now)).toBe(
    'Saved today at 14:21 · Future date',
  )
  expect(choiceDescription('sol', { ...cloud, sourceSavedAt: null }, [], now)).toBe(
    'Save date unavailable',
  )
  expect(saveDescription({ savedAt: 8.64e15 }, now)).toBe('Save date unavailable')
  expect(saveDescription({ savedAt: close + 1 }, now)).toBe('Saved today at 14:21 · Future date')
})

test('resume the latest clean device, cloud or interruption copy and stop on ambiguous dates or conflicts', () => {
  const device: OpeningChoice = { mode: 'sol', source: 'device', load: vi.fn() }
  const later: OpeningChoice = { ...device, mode: 'unknown', savedAt: 200 }
  const older: OpeningChoice = { ...device, mode: 'sandbox', savedAt: 100 }
  expect(recentFlights([])).toBeUndefined()
  expect(recentFlights([device])).toBe(device)
  expect(recentFlights([older, later])).toBe(later)
  expect(recentFlights([device, older, later])).toBeUndefined()
  const imported = { ...device, startCommit: crypto.randomUUID() }
  expect(recentFlights([imported, older, later])).toBe(later)
  expect(recentFlights([imported])).toBe(imported)
  expect(recentFlights([imported, { ...imported, mode: 'unknown' }])).toBeUndefined()
  expect(recentFlights([device, { ...device, mode: 'sandbox' }])).toBeUndefined()
  expect(recentFlights([later, { ...older, savedAt: later.savedAt! }])).toBeUndefined()
  expect(recentFlights([later, { ...older, source: 'autosave' }])).toBe(later)
  const cloud = { ...later, source: 'cloud' as const }
  expect(recentFlights([cloud])).toBe(cloud)
  expect(recentFlights([cloud, older])).toBe(cloud)
  expect(recentFlights([{ ...cloud, review: true }, older])).toBeUndefined()
  expect(recentFlights([later, { ...older, source: 'autosave', review: true }])).toBeUndefined()
})

test('a minute of skew is tolerated but future saves cannot decide between flights', () => {
  const now = Date.UTC(2026, 11, 28)
  vi.useFakeTimers({ now })
  const current: OpeningChoice = { mode: 'sol', source: 'device', savedAt: now, load: vi.fn() }
  const close: OpeningChoice = { ...current, mode: 'unknown', savedAt: now + 60_000 }
  const future: OpeningChoice = { ...current, mode: 'sandbox', savedAt: now + 60_001 }
  expect(recentFlights([current, close])).toBe(close)
  expect(recentFlights([future])).toBe(future)
  expect(recentFlights([{ ...future, review: true }])).toBeUndefined()
  expect(recentFlights([future, { ...close, savedAt: now + 86_400_000 }])).toBeUndefined()
  const choices = [future, current, close]
  expect(recentFlights(choices)).toBeUndefined()
  expect(choices).toEqual([close, current, future])
  expect(future.savedAt).toBe(now + 60_001)
  vi.setSystemTime(now + 60_001)
  expect(recentFlights(choices)).toBe(future)
})

// Open the resume screen over a fake pilot. Each answer picks from what is on offer.
function resume(
  { requested, ...overrides }: Record<string, unknown> & { requested?: FlightStart },
  ...answers: ((choices: OpeningChoice[]) => OpeningChoice | undefined)[]
) {
  vi.stubGlobal('document', { querySelector: () => ({}) })
  const offers: OpeningChoice[][] = []
  vi.mocked(chooseFlight).mockReset()
  vi.mocked(chooseFlight).mockImplementation(async (choices) => {
    offers.push(choices)
    return answers.shift()?.(choices)
  })
  const player = {
    signedIn: false,
    current: () => true,
    status: () => 'device',
    history: () => [],
    attention: () => undefined,
    refresh: async () => {},
    initialSync: () => undefined,
    hasBackup: async () => false,
    commitId: () => undefined,
    details: ({ savedAt }: { savedAt?: number }) => ({ savedAt }),
    archive: { inspect: async (mode: Mode) => ({ mode, revision: 0, seed: null, time: 0 }) },
    autosave: { read: async () => undefined },
    ...overrides,
  }
  const exchange = vi.fn<Parameters<typeof continueFlight>[2]>().mockResolvedValue(undefined)
  const flown = continueFlight(
    player as unknown as FlightPlayer,
    new AbortController().signal,
    exchange,
    requested,
  ).then((fresh) => !fresh)
  return { flown, offers, exchange }
}
const flightCopy = (id: string, savedAt: number) => ({
  id,
  savedAt,
  record: {
    voyage: { snapshot: { journal: { mode: 'sol', seed: 1, discoveries: [] } } },
  } as unknown as FlightRecord,
})

test('a continued device slot still requires review if its identity, clock or sync changes', async () => {
  const requested = { mode: 'sol', seed: 1 } as const
  const id = crypto.randomUUID()
  const saved = { ...requested, revision: 2, savedAt: Date.now() }
  const device = {
    requested,
    archive: { inspect: async () => saved },
    commitId: () => id,
  }
  const history = {
    state: { pendingStart: 'mode=sol' },
    replaceState(state: { pendingStart: string }) {
      this.state = state
    },
  }
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('history', history)
  const chosen = resume(device, ([flight]) => flight)
  expect(await chosen.flown).toBe(true)
  const entry = history.state
  expect(entry).toEqual({ pendingStart: 'mode=sol', startCommit: { continued: id } })
  const unchanged = resume(device)
  expect(await unchanged.flown).toBe(true)
  expect(unchanged.offers).toHaveLength(0)

  for (const changed of [
    { commitId: () => crypto.randomUUID() },
    { commitId: () => undefined },
    { archive: { inspect: async () => ({ ...saved, seed: 2 }) } },
    { archive: { inspect: async () => ({ ...saved, savedAt: Date.now() + 90_000 }) } },
    { signedIn: true, status: () => 'signIn' },
    { signedIn: true, status: () => 'offline' },
    {
      signedIn: true,
      attention: () => 'conflict',
      history: () => [{ id: 'cloud', savedAt: Date.now() }],
      state: async () => ({ revision: 2, pending: {}, base: null }),
    },
    {
      autosave: {
        read: async () => ({ ...flightCopy('unresolved', 123), baseRevision: 1 }),
      },
    },
    {
      // A linked interruption can share the device commit ID. Continue
      // selected the device copy, so this is a new recovery decision.
      autosave: {
        read: async () => ({ ...flightCopy('linked', 123), baseRevision: 1, pendingCommit: id }),
      },
    },
  ]) {
    history.state = entry
    const check = resume({ ...device, ...changed })
    expect(await check.flown).toBe(false)
    expect(check.offers).toHaveLength(1)
    expect(check.exchange).not.toHaveBeenCalled()
    expect(history.state).toEqual({ pendingStart: 'mode=sol' })
  }
})

test('an earlier checkpoint needs the original device write and its distinct fallback on reload', async () => {
  const requested = { mode: 'sol', seed: 1 } as const
  const header = { ...requested, revision: 2, savedAt: Date.now() }
  const id = crypto.randomUUID()
  const entry = { pendingStart: 'mode=sol', startCommit: { continued: id, checkpoint: true } }
  const history = {
    state: entry,
    replaceState(state: typeof entry) {
      this.state = state
    },
  }
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('history', history)
  const device = {
    requested,
    archive: { inspect: async () => header },
    commitId: () => id,
    hasCheckpoint: () => true,
  }
  const same = resume(device)
  expect(await same.flown).toBe(true)
  expect(same.exchange.mock.calls[0]![0]).toEqual({ kind: 'load', header, checkpoint: true })
  expect(history.state).toEqual(entry)
  for (const changed of [{ commitId: () => crypto.randomUUID() }, { hasCheckpoint: () => false }]) {
    history.state = entry
    const other = resume({ ...device, ...changed }, ([flight]) => flight)
    expect(await other.flown).toBe(true)
    expect(other.offers).toHaveLength(1)
    expect(other.exchange.mock.calls[0]![0]).toEqual({ kind: 'load', header })
    expect(history.state.startCommit).not.toHaveProperty('checkpoint')
  }
})

test('a network outage can resume one verified device flight without bypassing a sign-in or conflict decision', async () => {
  const device = {
    signedIn: true,
    status: () => 'offline',
    archive: {
      inspect: async (mode: Mode) => ({ mode, revision: mode === 'sol' ? 1 : 0, savedAt: 1000 }),
    },
  }
  const local = resume(device)
  expect(await local.flown).toBe(true)
  expect(local.offers).toHaveLength(0)
  expect(local.exchange.mock.calls[0]![0]).toMatchObject({ kind: 'load', header: { mode: 'sol' } })
  for (const change of [
    { status: () => 'signIn', openAccount: vi.fn() },
    { attention: () => 'conflict' },
    { autosave: { read: async () => ({ ...flightCopy('stale', 2000), baseRevision: 2 }) } },
  ]) {
    const review = resume({ ...device, ...change }, ([first]) => first)
    await review.flown
    expect(review.offers).toHaveLength(1)
    expect(vi.mocked(chooseFlight).mock.lastCall?.[1]).toContain('older progress')
  }
})

test('offline reload follows only the interruption matching this exit and its committed slot', async () => {
  const requested = { mode: 'sol', seed: 1 } as const
  const id = crypto.randomUUID()
  const header = { ...requested, revision: 2, savedAt: 2000 }
  const copy = { ...flightCopy('closing', 1000), baseRevision: 1, pendingCommit: id }
  const pilot = {
    requested,
    signedIn: true,
    status: () => 'offline',
    archive: { inspect: async () => header },
    autosave: { read: async () => copy },
    commitId: () => id,
  }
  const entry: { pendingStart: string; startCommit?: unknown } = {
    pendingStart: 'mode=sol',
    startCommit: id,
  }
  const history = {
    state: entry,
    replaceState(state: typeof entry) {
      this.state = state
    },
  }
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('history', history)
  const recovery = resume(pilot)
  expect(await recovery.flown).toBe(true)
  expect(recovery.offers).toHaveLength(0)
  expect(recovery.exchange.mock.calls[0]![0]).toEqual({
    kind: 'recover',
    autosave: copy,
    previous: header,
  })
  expect(history.state).toEqual({ pendingStart: 'mode=sol' })

  for (const { startCommit, ...changes } of [
    { startCommit: undefined },
    { startCommit: crypto.randomUUID() },
    { startCommit: { continued: id } },
    { startCommit: id, commitId: () => undefined },
    { startCommit: id, commitId: () => crypto.randomUUID() },
    { startCommit: id, requested: { ...requested, seed: 2 } },
    { startCommit: id, archive: { inspect: async () => ({ ...header, revision: 1 }) } },
    { startCommit: id, autosave: { read: async () => undefined } },
    { startCommit: id, attention: () => 'conflict' },
    { startCommit: id, status: () => 'signIn' },
  ]) {
    history.state = { pendingStart: 'mode=sol', startCommit }
    const review = resume({ ...pilot, ...changes })
    expect(await review.flown).toBe(false)
    expect(review.offers).toHaveLength(1)
    expect(vi.mocked(chooseFlight).mock.lastCall?.[1]).toContain('older progress')
  }
})

test('a future cloud or interruption date waits for a choice without applying either copy', async () => {
  const now = Date.now()
  const ahead = now + 86_400_000
  const fromCloud = vi.fn()
  const read = vi.fn().mockResolvedValue(flightCopy('closing', ahead))
  const { flown, offers, exchange } = resume(
    {
      signedIn: true,
      autosave: { read },
      archive: {
        inspect: async (mode: Mode) => ({
          mode,
          revision: mode === 'sandbox' ? 1 : 0,
          savedAt: now,
        }),
      },
      history: (mode: Mode) =>
        mode === 'unknown'
          ? [{ id: 'cloud', seed: 0, savedAt: ahead + 100, sourceSavedAt: ahead + 1 }]
          : [],
      attention: () => 'available',
      state: async () => ({ revision: 0, base: null, pending: null }),
      fromCloud,
    },
    ([first]) => first,
  )
  expect(await flown).toBe(true)
  expect(offers[0]?.map((item) => item.source)).toEqual(['device', 'autosave', 'cloud'])
  expect(offers[0]?.[2]).toMatchObject({ mode: 'unknown', seed: 0 })
  expect(vi.mocked(chooseFlight).mock.lastCall?.[4].future.map((item) => item.savedAt)).toEqual([
    ahead,
    ahead + 1,
  ])
  expect(exchange).toHaveBeenCalledWith(
    { kind: 'load', header: expect.objectContaining({ mode: 'sandbox' }) },
    expect.any(AbortSignal),
  )
  expect(fromCloud).not.toHaveBeenCalled()
  expect(read).toHaveBeenCalledOnce()
})

test('later receipts cannot break a tie or supply a missing flight date on a clean device', async () => {
  for (const sourceSavedAt of [null, 100]) {
    const sol = { id: 'a', savedAt: 200, sourceSavedAt: 100 }
    const sandbox = { id: 'b', savedAt: 300, sourceSavedAt }
    const { flown, offers, exchange } = resume({
      signedIn: true,
      history: (mode: Mode) => (mode === 'sol' ? [sol] : mode === 'sandbox' ? [sandbox] : []),
      state: async () => ({ revision: 0, pending: null, base: null }),
      attention: () => 'available',
    })
    expect(await flown).toBe(false)
    expect(exchange).not.toHaveBeenCalled()
    expect(offers[0]?.map((item) => item.savedAt)).toEqual([100, sourceSavedAt ?? undefined])
    if (sourceSavedAt === null) expect(saveDescription(sandbox)).toBe('Save date unavailable')
  }
})

test('a recovery choice left open never adopts a copy that another tab replaced or cleared', async () => {
  for (const next of [flightCopy('newer', 2), undefined]) {
    // This interrupted writer saw a different device revision, so the first
    // copy must be reviewed even though it is the only candidate.
    const read = vi
      .fn()
      .mockResolvedValueOnce({ ...flightCopy('first', 1), baseRevision: 1 })
      .mockResolvedValue(next)
    const { flown, offers, exchange } = resume(
      { autosave: { read } },
      ([first]) => first,
      () => undefined,
    )
    expect(await flown).toBe(false)
    expect(exchange).not.toHaveBeenCalled()
    expect(offers.map((o) => o.map((c) => c.savedAt))).toEqual([[1], next ? [2] : []])
    expect(vi.mocked(chooseFlight).mock.lastCall?.[1]).toMatch(/autosave changed in another tab/)
  }
  const copy = flightCopy('first', 1)
  const same = resume({ autosave: { read: async () => copy } })
  expect(await same.flown).toBe(true)
  expect(same.offers).toHaveLength(0)
  expect(same.exchange).toHaveBeenCalledWith(
    { kind: 'recover', autosave: copy, previous: expect.objectContaining({ revision: 0 }) },
    expect.any(AbortSignal),
  )
})

test('when another tab retires the displayed copy, recheck its reservation before continuing', async () => {
  const protectExisting = vi.fn()
  const read = vi.fn().mockResolvedValueOnce(flightCopy('first', 2)).mockResolvedValue(undefined)
  const { flown, exchange } = resume(
    {
      autosave: { read, reserved: 'existing', protectExisting },
      archive: {
        inspect: async (mode: Mode) => ({
          mode,
          revision: mode === 'sol' ? 1 : 0,
          seed: 1,
          time: 0,
          savedAt: 1,
        }),
      },
    },
    (choices) => choices.find((choice) => choice.source === 'autosave'),
    (choices) => choices.find((choice) => choice.source === 'device'),
  )
  expect(await flown).toBe(true)
  expect(protectExisting).toHaveBeenCalledOnce()
  expect(protectExisting).toHaveBeenCalledBefore(exchange)
})

test('an interrupted edit takes precedence over its own parent even when the clock moves backwards', async () => {
  for (const parentDate of [undefined, 50, 100]) {
    const copy = { ...flightCopy('replacement', 50), baseRevision: 4, replacing: true }
    const { flown, offers, exchange } = resume({
      autosave: { read: async () => copy },
      archive: {
        inspect: async (mode: Mode) => ({
          mode,
          revision: mode === 'sol' ? 4 : 0,
          seed: 1,
          time: 12,
          savedAt: parentDate,
        }),
      },
    })
    expect(await flown).toBe(true)
    expect(offers).toHaveLength(0)
    expect(exchange).toHaveBeenCalledWith(
      { kind: 'recover', autosave: copy, previous: expect.objectContaining({ revision: 4 }) },
      expect.any(AbortSignal),
    )
  }
})

test('an interruption can follow only its exact in-flight commit', async () => {
  const pendingCommit = crypto.randomUUID()
  for (const [revision, commit, resumes] of [
    [5, pendingCommit, true],
    [5, crypto.randomUUID(), false],
    [5, undefined, false],
    [6, pendingCommit, false],
  ] as const) {
    const copy = { ...flightCopy('closing', 50), baseRevision: 4, pendingCommit }
    const { flown, offers, exchange } = resume({
      autosave: { read: async () => copy },
      archive: {
        inspect: async (mode: Mode) => ({
          mode,
          revision: mode === 'sol' ? revision : 0,
          seed: 1,
          time: 12,
          savedAt: 100,
        }),
      },
      commitId: () => commit,
    })
    expect(await flown).toBe(resumes)
    if (resumes) {
      expect(offers).toHaveLength(0)
      expect(exchange).toHaveBeenCalledWith(
        { kind: 'recover', autosave: copy, previous: expect.objectContaining({ revision }) },
        expect.any(AbortSignal),
      )
    } else {
      expect(offers[0]?.map((o) => o.source)).toEqual(['device', 'autosave'])
      expect(exchange).not.toHaveBeenCalled()
    }
  }
})

test('a device save made during the cloud check is offered instead of the older one', async () => {
  let revision = 1
  const { flown, offers } = resume(
    {
      signedIn: true,
      archive: {
        inspect: async (mode: Mode) => ({
          mode,
          revision: mode === 'sol' ? revision : 0,
          seed: 1,
          time: 0,
          savedAt: revision,
        }),
      },
      history: (mode: Mode) => (mode === 'sol' ? [{ id: 'cloud', savedAt: 9 }] : []),
      attention: () => 'conflict',
      async state() {
        revision = 2
        return { revision, base: null }
      },
    },
    () => undefined,
  )
  expect(await flown).toBe(false)
  expect(offers.map((o) => o.map((c) => [c.source, c.savedAt]))).toEqual([
    [
      ['cloud', 9],
      ['device', 2],
    ],
  ])
})

test('a failed automatic download still offers the clean copy from this device', async () => {
  const apply = vi.fn().mockRejectedValue(new Error('Download interrupted'))
  const { flown, offers, exchange } = resume(
    {
      signedIn: true,
      archive: {
        inspect: async (mode: Mode) => ({
          mode,
          revision: mode === 'sol' ? 1 : 0,
          seed: 1,
          time: 0,
          savedAt: 10,
        }),
      },
      history: (mode: Mode) => (mode === 'sol' ? [{ id: 'next', savedAt: 20 }] : []),
      state: async () => ({ revision: 1, base: 'previous', pending: null }),
      attention: () => 'available',
      fromCloud: () => ({ apply }),
    },
    (choices) => choices.find((choice) => choice.source === 'device'),
  )
  expect(await flown).toBe(true)
  expect(apply).toHaveBeenCalledOnce()
  expect(offers.map((group) => group.map((choice) => choice.source))).toEqual([['cloud', 'device']])
  expect(exchange).toHaveBeenCalledWith(
    { kind: 'load', header: expect.objectContaining({ mode: 'sol', revision: 1 }) },
    expect.any(AbortSignal),
  )
})

test('a damaged save replaced just before the menu closes still counts as saved', async () => {
  vi.stubGlobal('document', { hidden: false })
  const offer = { mode: 'sol', fingerprint: 'print', bytes: 1 }
  const life = new AbortController()
  const saved = { mode: 'sol', revision: 2 }
  const ticket = {
    offer,
    dispose() {},
    async replace() {
      life.abort()
      return saved
    },
  }
  const damaged = { kind: 'damaged', generation: 1, offer }
  const recovery = journeyRecovery(
    {
      archive: {
        assessSlot: async () => damaged,
        reviewSlot: async () => ({ kind: 'ready', ticket }),
      },
      voyage: { authority: { mode: 'sol' } },
    } as unknown as Passage,
    () => ({
      record: { voyage: { snapshot: { time: 0 } } } as FlightRecord,
      approach: false,
    }),
  )
  await recovery.inspect(life.signal)
  await recovery.prepare('sol', life.signal)
  const action = { type: 'recoverVoyage', mode: 'sol', fingerprint: 'print' } as const
  await expect(recovery.replace(action, life.signal)).resolves.toBe(saved)
  expect(recovery.sample(false).canRecover).toBe(false)
})

let disposeCard: (() => void) | undefined
afterEach(() => {
  disposeCard?.()
  disposeCard = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// Drive the real crash-card controller without waiting on a renderer or IndexedDB.
function crashCard(
  read: FlightPlayer['autosave']['read'],
  retry?: Passage['retry'],
  body = { id: 'mars', name: 'Mars' },
) {
  vi.stubGlobal('document', new EventTarget())
  vi.stubGlobal('window', globalThis)
  const update = vi.fn<ReturnType<typeof createFlightEnd>['update']>()
  let buttons!: Parameters<typeof createFlightEnd>[5]
  let retryNote: string | undefined
  vi.mocked(createFlightEnd).mockImplementationOnce(
    (_root, _cause, _body, _hull, _mode, actions, _details, _hasCheckpoint, note) => {
      buttons = actions
      retryNote = note
      return { update, dispose() {} }
    },
  )
  const protectExisting = vi.fn<FlightPlayer['autosave']['protectExisting']>()
  const exchange = vi.fn<Passage['exchange']>().mockResolvedValue(undefined)
  const passage = {
    voyage: { authority: { mode: 'sandbox', seed: 7 } },
    archive: { inspect: async (mode: Mode) => ({ mode, revision: 0, seed: null, time: 0 }) },
    player: { autosave: { read, protectExisting } },
    ...(retry && { retry }),
    exchange,
  }
  const ticks = {
    endCause: 'Hard landing',
    current: () => ({
      primary: { body },
      sources: [{ body }, { body: { id: 'mars', name: 'Mars' } }],
    }),
    ship: { integrity: 0 },
  }
  const journey = connectJourney(
    {} as HTMLElement,
    passage as unknown as Passage,
    {} as Progression,
    ticks as unknown as Ticks,
    {} as Parameters<typeof connectJourney>[4],
    {} as Parameters<typeof connectJourney>[5],
    vi.fn(),
  )
  disposeCard = journey.dispose
  journey.update('flight')
  return { buttons, update, exchange, protectExisting, retryNote }
}

test('crash retry note describes practice and shared landings while keeping ordinary restarts unchanged', () => {
  const read = vi.fn<FlightPlayer['autosave']['read']>().mockResolvedValue(undefined)
  const practice = crashCard(
    read,
    { kind: 'new', mode: 'sandbox', seed: 7, approach: { bodyId: 'earth', site: null } },
    { id: 'earth', name: 'Earth' },
  )
  expect(practice.retryNote).toBe(
    'Restart above the same Earth landing site with a fresh ship and journal.',
  )
  disposeCard?.()

  const shared = crashCard(
    read,
    {
      kind: 'new',
      mode: 'sandbox',
      seed: 7,
      spot: { seed: 7, body: 'moon', site: { latitude: 0, longitude: 0 } },
    },
    { id: 'moon', name: 'Moon' },
  )
  expect(shared.retryNote).toBe(
    'Restart above the same Moon landing site with a fresh ship and journal.',
  )
  disposeCard?.()

  const elsewhere = crashCard(
    read,
    { kind: 'new', mode: 'sandbox', seed: 7, approach: { bodyId: 'mars', site: null } },
    { id: 'moon', name: 'Moon' },
  )
  expect(elsewhere.retryNote).toContain('above the same Mars landing site')
  disposeCard?.()

  const ordinary = crashCard(read, { kind: 'new', mode: 'sol', seed: 1 })
  expect(ordinary.retryNote).toBeUndefined()
})

test('immediate retry cancels inspection and protects storage before restarting', async () => {
  const read = vi.fn(
    (signal: AbortSignal) =>
      new Promise<undefined>((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      }),
  )
  const card = crashCard(read)
  let finish!: () => void
  card.protectExisting.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve
    }),
  )
  card.buttons.retry()
  expect(read.mock.calls[0]![0].aborted).toBe(true)
  await vi.waitFor(() => expect(card.protectExisting).toHaveBeenCalledOnce())
  expect(card.exchange).not.toHaveBeenCalled()
  finish()
  await vi.waitFor(() =>
    expect(card.exchange).toHaveBeenCalledWith(
      { kind: 'new', mode: 'sandbox', seed: 7, retry: true },
      expect.any(AbortSignal),
    ),
  )
})

test('a changed recovery copy requires a fresh choice and a removed one disappears', async () => {
  const record = { voyage: { snapshot: { journal: { mode: 'sol' } } } } as FlightRecord
  const first = { id: 'first', savedAt: 1, record }
  const next = { id: 'next', savedAt: 2, record }
  const read = vi
    .fn<FlightPlayer['autosave']['read']>()
    .mockResolvedValueOnce(first)
    .mockResolvedValue(next)
  const card = crashCard(read)
  const shown = () => card.update.mock.lastCall?.[3]
  await vi.waitFor(() => expect(shown()?.savedAt).toBe(first.savedAt))
  card.buttons.recover!()
  await vi.waitFor(() => expect(shown()?.savedAt).toBe(next.savedAt))
  expect(card.exchange).not.toHaveBeenCalled()
  read.mockResolvedValue(undefined)
  card.buttons.recover!()
  await vi.waitFor(() => expect(shown()).toBeUndefined())
  expect(card.exchange).not.toHaveBeenCalled()
  expect(card.update.mock.lastCall?.[2]).toMatch(/Autosave changed/)
})

function setup({
  hovering = false,
  preview = false,
  recovered = '',
  checkpoint = false,
  reserved = undefined as FlightPlayer['autosave']['reserved'],
  writeDelay = 0,
} = {}) {
  vi.useFakeTimers()
  const doc = Object.assign(new EventTarget(), { hidden: false })
  vi.stubGlobal('document', doc)
  const announce = vi.fn()
  class Channel {
    postMessage = announce
    close() {}
  }
  vi.stubGlobal('window', Object.assign(new EventTarget(), { BroadcastChannel: Channel }))
  const ticks = {
    ship: {
      landed: false,
      frameId: 'earth',
      fuel: 100,
      hold: 'damp',
      position: { x: 6400000, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
    },
    planning: { display: { guidance: null as { phase: string } | null } },
    inGas: () => false,
    endCause: '',
    nav: { target: 'earth', warp: 1, nodes: [], paused: false },
    ports: { log: {}, display: { port: null as object | null } },
    missions: { revision: 0 },
    landing: { hovering, assisted: hovering, field: { samples: [] } },
    current: () => ({ time: 12 }),
  }
  const journal = {
    discoveries: [] as string[],
    sampled: [] as string[],
    visited: [],
    upgrades: [],
  }
  const saveProblem = vi.fn(() => '')
  const snapshot = vi.fn(() => ({ target: ticks.nav.target }) as unknown as FlightRecord)
  const autosave = {
    reserved,
    prepare: vi.fn(),
    claim: vi.fn(),
    write: vi.fn().mockResolvedValue(true),
    clear: vi.fn().mockResolvedValue(undefined),
  }
  const header: SlotHeader = { mode: 'sol', seed: 1, time: 10, revision: 1 }
  const slot = { header, revision: 1, replacing: false }
  const write = vi.fn<FlightPlayer['archive']['write']>().mockImplementation(async (prior) => {
    if (writeDelay) await new Promise((resolve) => setTimeout(resolve, writeDelay))
    return { ...header, time: 12, revision: prior.revision + 1 }
  })
  const player = {
    autosave,
    archive: { write },
    state: vi.fn(async () => ({ revision: slot.revision })),
    current: vi.fn(() => true),
    flushSync: vi.fn(),
    hasBackup: vi.fn().mockResolvedValue(false),
    keptSeparate: () => false,
  }
  const failed = vi.fn()
  const progress = flightProgress(
    player as unknown as FlightPlayer,
    ticks as unknown as Ticks,
    { journal } as unknown as Progression,
    {
      checkpoint: () => ({ record: snapshot(), approach: false }),
      saveProblem,
    } as unknown as ReturnType<typeof trackFlight>,
    failed,
    {
      voyage: { authority: { mode: 'sol', seed: 1 } } as Passage['voyage'],
      time: 10,
      preview,
      ...(recovered && { recovered: { id: recovered, pendingCommit: 'source' } }),
      verifyPrevious: vi.fn(),
    },
    slot,
    checkpoint,
  )
  disposeCard = progress.dispose
  const hide = () => {
    doc.hidden = true
    doc.dispatchEvent(new Event('visibilitychange'))
  }
  return {
    progress,
    announce,
    ticks,
    journal,
    autosave,
    write,
    slot,
    snapshot,
    player,
    failed,
    hide,
    saveProblem,
  }
}

test('an adopted checkpoint leaves a preview before its first write completes', async () => {
  const state = { flightStarted: true }
  const replaceState = vi.fn()
  vi.stubGlobal('history', { state, replaceState })
  vi.stubGlobal('location', new URL('https://example.org/play?seed=42&body=moon&tag=1#pilot'))
  const { progress, autosave } = setup({ checkpoint: true })
  expect(replaceState).toHaveBeenCalledExactlyOnceWith(state, '', '/play?tag=1#pilot')
  expect(autosave.write).toHaveBeenCalledOnce()
  await progress.flush()
})

test.each(['stale', 'pilot', 'root'])('leave the location alone on a %s edit', (reason) => {
  const replaceState = vi.fn()
  vi.stubGlobal('history', { state: {}, replaceState })
  const path = reason === 'root' ? '/' : '/play'
  vi.stubGlobal('location', new URL('https://example.org' + path + '?observatory=sun'))
  const { progress, player, ticks } = setup()
  if (reason === 'stale') progress.inspected({ mode: 'sol', seed: 1, revision: 2, time: 10 })
  if (reason === 'pilot') player.current.mockReturnValue(false)
  ticks.nav.target = 'mars'
  progress.observe()
  expect(replaceState).not.toHaveBeenCalled()
})

test('an old flight finishing a write leaves the new flight’s refresh choice alone', async () => {
  const { progress, ticks, write, slot } = setup()
  let finish!: (header: SlotHeader) => void
  write.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  ticks.nav.target = 'moon'
  progress.observe()
  const saving = progress.flush()
  expect(write).toHaveBeenCalledOnce()
  progress.dispose()

  const choice = { pendingStart: 'mode=unknown&galaxy=42', startCommit: { continued: 'new' } }
  const history = { state: choice, replaceState: vi.fn() }
  vi.stubGlobal('history', history)
  Object.assign(window, { history })
  finish({ ...slot.header, revision: 2 })
  await saving
  expect(history.replaceState).not.toHaveBeenCalled()
})

test('survey warnings follow the last earned change through delayed commits, even under thrust', async () => {
  const { progress, ticks, journal, write, slot, snapshot, saveProblem } = setup()
  saveProblem.mockReturnValue('In the atmosphere')
  expect(progress.surveySave()).toBe('blocked')
  expect(snapshot).not.toHaveBeenCalled()
  saveProblem.mockReturnValue('')
  const pending: ((header: SlotHeader) => void)[] = []
  write.mockImplementation(() => new Promise((resolve) => pending.push(resolve)))
  journal.discoveries = ['earth']
  progress.observe()
  expect(progress.surveySave()).toBe('pending')
  saveProblem.mockReturnValue('In the atmosphere')
  expect(progress.surveySave()).toBe('blockedWithRewards')
  saveProblem.mockReturnValue('')
  journal.sampled = ['earth']
  progress.observe()
  pending[0]!({ ...slot.header, revision: 2 })
  await vi.advanceTimersByTimeAsync(0)
  expect(write).toHaveBeenCalledTimes(2)
  expect(progress.surveySave()).toBe('pending')
  ticks.ship.fuel--
  progress.observe()
  pending[1]!({ ...slot.header, revision: 3 })
  await vi.advanceTimersByTimeAsync(0)
  expect(progress.stats()).toEqual({ unsaved: true, checkpoints: 2 })
  expect(progress.surveySave()).toBe('ready')
  saveProblem.mockReturnValue('In the atmosphere')
  expect(progress.surveySave()).toBe('blocked')
})

test('leaving warns only while progress cannot be saved and reports the way back to safety', async () => {
  const { progress, ticks, journal, snapshot, saveProblem, write } = setup()
  ticks.landing.assisted = true
  saveProblem.mockReturnValue('Wait for touchdown or reach open space')
  snapshot.mockImplementation(() => {
    throw new Error(saveProblem())
  })
  expect(progress.leaveWarning()).toBe('')
  journal.discoveries = ['moon']
  progress.observe()
  await progress.flush()
  expect(write).not.toHaveBeenCalled()
  expect(progress.leaveWarning()).toMatch(/lose.*survey.*Land under control.*open space.*autosave/)
  ticks.landing.assisted = false
  saveProblem.mockReturnValue('Finish or abort the burn first')
  expect(progress.leaveWarning()).toMatch(/Finish or abort the burn first/)
  saveProblem.mockReturnValue('')
  snapshot.mockReturnValue({} as FlightRecord)
  await progress.wait(new AbortController().signal)
  expect(write).toHaveBeenCalledOnce()
  expect(progress.leaveWarning()).toBe('')
  ticks.ship.fuel--
  progress.observe()
  write.mockRejectedValueOnce(new Error('unavailable'))
  await progress.wait(new AbortController().signal)
  expect(progress.leaveWarning()).toMatch(/lose flight progress.*storage/)
  await progress.wait(new AbortController().signal)
  expect(progress.leaveWarning()).toBe('')
})

test('successive rewards follow a slow replacement without rotating the backup twice', async () => {
  const { progress, journal, snapshot, slot, write, autosave } = setup({ writeDelay: 2000 })
  snapshot.mockImplementation(() => ({ samples: journal.sampled }) as unknown as FlightRecord)
  slot.replacing = true
  journal.discoveries = ['earth']
  progress.observe()
  expect(autosave.write).toHaveBeenCalledOnce()
  const survey = autosave.write.mock.calls[0]![3]
  expect(survey).toBeTruthy()
  await vi.advanceTimersByTimeAsync(100)
  expect(autosave.write).toHaveBeenCalledBefore(write)
  expect(write.mock.calls[0]![4]).toMatchObject({ commitId: survey, preservePrevious: true })
  for (const body of ['earth', 'moon']) {
    journal.sampled = [...journal.sampled, body]
    progress.observe()
    expect(autosave.write).toHaveBeenLastCalledWith(
      { samples: journal.sampled },
      1,
      true,
      survey,
      survey,
      {},
    )
  }
  progress.preserve()
  expect(autosave.write).toHaveBeenCalledTimes(3)
  expect(write).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(2000)
  expect(autosave.clear).not.toHaveBeenCalled()
  expect(progress.surveySave()).toBe('pending')
  const collection = write.mock.calls[1]![4]!
  expect(collection.commitId).not.toBe(survey)
  expect(collection.preservePrevious).toBe(false)
  expect(autosave.write).toHaveBeenLastCalledWith(
    { samples: ['earth', 'moon'] },
    2,
    false,
    collection.commitId,
    survey,
    {},
  )
  await vi.advanceTimersByTimeAsync(2000)
  expect(slot.revision).toBe(3)
  expect(progress.surveySave()).toBe('ready')
  expect(autosave.clear).toHaveBeenCalledExactlyOnceWith('sol')
})

test.each(['unchanged', 'newer flight edit'])(
  'the survey receipt waits for an empty recovery slot with %s',
  async (scenario) => {
    const { progress, journal, autosave, announce, slot, ticks } = setup()
    let retire!: () => void
    autosave.clear.mockImplementationOnce(() => new Promise<void>((resolve) => (retire = resolve)))
    journal.discoveries = ['earth']
    progress.observe()
    if (scenario === 'newer flight edit') {
      ticks.nav.warp = 2
      progress.observe()
      ticks.nav.warp = 1
      progress.observe()
    }
    await vi.advanceTimersByTimeAsync(0)
    expect(slot.revision).toBe(2)
    expect(progress.stats().unsaved).toBe(scenario === 'newer flight edit')
    expect(autosave.clear).toHaveBeenCalledOnce()
    expect(progress.surveySave()).toBe('pending')
    expect(announce).not.toHaveBeenCalled()
    retire()
    await vi.advanceTimersByTimeAsync(0)
    expect(announce).toHaveBeenCalledExactlyOnceWith(null)
    expect(progress.surveySave()).toBe('ready')
    expect(progress.stats().unsaved).toBe(scenario === 'newer flight edit')
    journal.sampled = ['earth']
    progress.observe()
    expect(autosave.write.mock.calls[1]![4]).toBeUndefined()
    expect(progress.surveySave()).toBe('pending')
    await progress.flush()
    expect(announce).toHaveBeenCalledTimes(2)
  },
)

test.each(['resumed interruption', 'failed recovery refresh'])(
  'a warp edit still lets the verified save retire an older copy after a %s',
  async (scenario) => {
    const resumed = scenario === 'resumed interruption'
    const { progress, journal, ticks, autosave, announce, write, slot } = setup({
      recovered: resumed ? 'claimed' : '',
      writeDelay: 25,
    })
    if (resumed) {
      expect(autosave.claim).toHaveBeenCalledWith('claimed', 'sol')
      expect(autosave.write).not.toHaveBeenCalled()
    } else {
      // Retain the older copy, then fail to refresh it with the survey.
      ticks.nav.target = 'moon'
      progress.preserve()
      await vi.advanceTimersByTimeAsync(0)
      const older = autosave.write.mock.calls[0]![3]
      expect(older).toBeTruthy()
      autosave.write.mockRejectedValueOnce(new DOMException('Disk full', 'QuotaExceededError'))
      journal.discoveries = ['earth']
      progress.observe()
      expect(autosave.write.mock.calls[1]![4]).toBe(older)
    }
    expect(write).toHaveBeenCalledOnce()
    ticks.nav.warp = 2
    progress.observe()
    ticks.nav.warp = 1
    progress.observe()
    await vi.advanceTimersByTimeAsync(24)
    expect(autosave.clear).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(slot.revision).toBe(2)
    expect(progress.stats().unsaved).toBe(true)
    expect(autosave.clear).toHaveBeenCalledExactlyOnceWith('sol')
    expect(autosave.clear).toHaveBeenCalledBefore(announce)
    expect(announce).toHaveBeenCalledExactlyOnceWith(null)

    // Collect on the receipt can insert immediately, without a guarded read.
    journal.sampled = ['earth']
    progress.observe()
    expect(autosave.write.mock.calls.at(-1)!).toEqual([
      { target: ticks.nav.target },
      2,
      false,
      expect.any(String),
      undefined,
      {},
    ])
    await vi.advanceTimersByTimeAsync(25)
    expect(progress.surveySave()).toBe('ready')
  },
)

test('Collect during retirement compares the old ID and keeps its own new reservation', async () => {
  const { progress, journal, write, autosave } = setup()
  let retire!: () => void
  autosave.clear.mockImplementationOnce(() => new Promise<void>((resolve) => (retire = resolve)))
  journal.discoveries = ['earth']
  progress.observe()
  await vi.advanceTimersByTimeAsync(0)
  expect(autosave.clear).toHaveBeenCalledOnce()
  const survey = write.mock.calls[0]![4]!.commitId
  expect(progress.surveySave()).toBe('pending')
  journal.sampled = ['earth']
  progress.observe()
  const collection = autosave.write.mock.calls[1]![3]
  expect(collection).toBeTruthy()
  expect(collection).not.toBe(survey)
  expect(autosave.write).toHaveBeenLastCalledWith(
    { target: 'earth' },
    2,
    false,
    collection,
    survey,
    {},
  )
  retire()
  await progress.flush()
  expect(write.mock.calls[1]![4]!.commitId).toBe(collection)
  expect(autosave.write).toHaveBeenCalledTimes(2)
  expect(autosave.clear).toHaveBeenCalledTimes(2)
  expect(progress.surveySave()).toBe('ready')
})

test('a timed-out deletion and failed refresh still require the survey ID on retry', async () => {
  const { progress, journal, autosave, write, announce } = setup()
  const timeout = new DOMException('Timed out', 'TimeoutError')
  autosave.clear.mockRejectedValueOnce(timeout)
  journal.discoveries = ['earth']
  progress.observe()
  await progress.flush()
  const survey = write.mock.calls[0]![4]!.commitId
  expect(survey).toBeTruthy()
  expect(progress.surveySave()).toBe('ready')
  expect(announce).toHaveBeenCalledExactlyOnceWith(null)

  autosave.write.mockRejectedValueOnce(timeout)
  write.mockRejectedValueOnce(timeout)
  journal.sampled = ['earth']
  progress.observe()
  await progress.flush()
  expect(autosave.write.mock.calls[1]![4]).toBe(survey)
  expect(progress.surveySave()).toBe('storage')
  await vi.advanceTimersByTimeAsync(10000)
  expect(autosave.write.mock.calls[2]![4]).toBe(survey)
  expect(autosave.clear).toHaveBeenCalledTimes(2)
  expect(progress.surveySave()).toBe('ready')
})

test.each([
  { scenario: 'quota failure', aborts: 1 },
  { scenario: 'retry', aborts: 2 },
  { scenario: 'other tab', aborts: 1 },
  { scenario: 'pending insert', aborts: 0 },
  { scenario: 'successful refresh', aborts: 0 },
])(
  'overlapping recovery writes respect the last stored copy ($scenario)',
  async ({ scenario, aborts }) => {
    const { progress, ticks, snapshot, player, write } = setup()
    snapshot.mockImplementation(() => ({
      ...flightCopy('', 1).record,
      target: ticks.nav.target,
    }))
    // Run the real recovery writer and progress handlers. IndexedDB processes
    // the requests in order, rolling back a failed put before the next read.
    let stored: Autosave | undefined
    let failures = 0
    const other = { ...flightCopy(crypto.randomUUID(), 1), pendingCommit: crypto.randomUUID() }
    const transaction = vi.fn(() => {
      let pending: Autosave | undefined
      const put = (copy: Autosave) => (pending = copy)
      const request = {
        get result() {
          return stored
        },
        onsuccess: undefined as (() => void) | undefined,
      }
      const tx = {
        objectStore: () => ({ get: () => request, add: put, put }),
        commit() {},
        error: new DOMException('Full', 'QuotaExceededError'),
        onabort: undefined as (() => void) | undefined,
        oncomplete: undefined as (() => void) | undefined,
      }
      queueMicrotask(() => {
        request.onsuccess?.()
        if (pending && failures > 0) {
          failures--
          tx.onabort?.()
          if (scenario === 'other tab') stored = other
          return
        }
        if (pending) stored = pending
        tx.oncomplete?.()
      })
      return tx
    })
    const db = { transaction, close() {} } as unknown as IDBDatabase
    vi.spyOn(storage, 'connections').mockReturnValue(async () => db)
    vi.spyOn(storage, 'hasKey').mockResolvedValue(false)
    vi.spyOn(storage, 'transact').mockImplementation(async (_, key, _signal, options, visit) => {
      expect(key).toEqual(storage.recoveryKey)
      expect(options.write).toBe(true)
      const store = {
        delete() {
          stored = undefined
        },
      } as unknown as IDBObjectStore
      return visit(stored, store, 0, storage.absent)
    })
    const recovery = recoverySlot()
    try {
      await recovery.protectExisting(new AbortController().signal)
      await recovery.prepare()
      Object.assign(player, { autosave: recovery })
      ticks.nav.target = 'moon'
      progress.preserve()
      expect(transaction).toHaveBeenCalledOnce()
      if (scenario !== 'pending insert') await vi.advanceTimersByTimeAsync(0)
      const original = stored
      if (scenario !== 'pending insert') expect(original?.record).toMatchObject({ target: 'moon' })

      failures = aborts
      ticks.nav.target = 'mars'
      progress.preserve()
      if (scenario !== 'pending insert') expect(transaction).toHaveBeenCalledTimes(2)
      ticks.nav.target = 'venus'
      progress.preserve()
      await vi.advanceTimersByTimeAsync(0)
      if (scenario === 'retry') {
        expect(stored).toBe(original)
        progress.preserve()
        await vi.advanceTimersByTimeAsync(0)
      }
      expect(failures).toBe(0)
      const latest = stored
      await progress.flush()
      expect(write).toHaveBeenCalledOnce()
      expect(progress.stats()).toEqual({ unsaved: false, checkpoints: 1 })
      if (scenario === 'other tab') {
        expect(recovery.reserved).toBe('existing')
        expect(stored).toBe(other)
      } else {
        expect(latest?.record).toMatchObject({ target: 'venus' })
        expect(latest?.pendingCommit).toBe(write.mock.calls[0]![4]!.commitId)
        expect(recovery.reserved).toBeUndefined()
        expect(stored).toBeUndefined()
      }
    } finally {
      recovery.dispose()
      vi.restoreAllMocks()
    }
  },
)

test.each(['existing', 'unavailable'] as const)(
  'a new sample leaves a recovery slot marked %s alone',
  async (reserved) => {
    const { progress, journal, autosave, write } = setup({ reserved })
    journal.sampled = ['earth']
    progress.observe()
    progress.preserve()
    await progress.flush()
    expect(write).toHaveBeenCalledOnce()
    expect(autosave.write).not.toHaveBeenCalled()
    expect(autosave.clear).not.toHaveBeenCalled()
  },
)

test.each(['unsafe', 'stale', 'changed pilot', 'disposed'])(
  'a reward during a slow save cannot bypass a guard (%s)',
  async (reason) => {
    const { progress, ticks, journal, slot, snapshot, player, autosave, write } = setup()
    // A competing revision also makes the outstanding compare-and-swap fail.
    if (reason === 'stale') write.mockRejectedValueOnce(new ArchiveConflict())
    ticks.nav.target = 'moon'
    progress.observe()
    const saving = progress.flush()
    if (reason === 'unsafe')
      snapshot.mockImplementation(() => {
        throw Error('Burning')
      })
    if (reason === 'stale') progress.inspected({ ...slot.header, revision: 2 })
    if (reason === 'changed pilot') player.current.mockReturnValue(false)
    if (reason === 'disposed') progress.dispose()
    journal.sampled = ['moon']
    progress.observe()
    progress.preserve()
    expect(autosave.write).not.toHaveBeenCalled()
    await saving
    expect(write).toHaveBeenCalledOnce()
    expect(autosave.write).not.toHaveBeenCalled()
  },
)

test('a revision marker cannot turn an unreadable flight into a loadable update on focus', async () => {
  const { progress, slot, player, ticks, write, autosave, hide, failed } = setup()
  Object.assign(slot, { unreadable: true, header: undefined, revision: 0 })
  player.state.mockResolvedValue({ revision: 2 })
  window.dispatchEvent(new Event('focus'))
  await vi.advanceTimersByTimeAsync(0)
  expect(progress.surveySave()).toBe('storage')
  expect(progress.status()).toContain('Autosave unavailable')
  expect(failed).toHaveBeenCalledWith(progress.status())
  ticks.nav.target = 'mars'
  progress.observe()
  hide()
  await vi.advanceTimersByTimeAsync(11000)
  expect(slot.revision).toBe(0)
  expect(write).not.toHaveBeenCalled()
  expect(autosave.write).not.toHaveBeenCalled()
})

test('focus checks the local revision without advancing the selection or trusting another tab', async () => {
  const { progress, player, slot, write, ticks, hide, autosave } = setup()
  const focus = async () => {
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(0)
  }
  player.state.mockResolvedValueOnce({ revision: 0 })
  await focus()
  expect(progress.surveySave()).toBe('ready')
  player.state.mockResolvedValue({ revision: 2 })
  await focus()
  expect(progress.surveySave()).toBe('stale')
  ticks.nav.target = 'mars'
  progress.observe()
  hide()
  expect(progress.surveySave()).toBe('stale')
  expect(slot.revision).toBe(1)
  expect(write).not.toHaveBeenCalled()
  expect(autosave.write).not.toHaveBeenCalled()
  expect(player.state).toHaveBeenCalledTimes(2)
})

test('target edits coalesce without a menu, and pausing flushes the next edit immediately', async () => {
  const { progress, ticks, autosave, write, slot } = setup()
  progress.observe()
  ticks.nav.target = 'moon'
  progress.observe()
  ticks.nav.target = 'mars'
  progress.observe()
  expect(autosave.prepare).toHaveBeenCalledOnce()
  expect(write).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1000)
  expect(write).toHaveBeenCalledOnce()
  expect(write.mock.calls[0]![1]).toMatchObject({ target: 'mars' })
  expect(slot.revision).toBe(2)
  expect(progress.status()).toBe('Autosaved on this device')
  ticks.nav.target = 'moon'
  ticks.nav.paused = true
  progress.observe()
  await progress.flush()
  expect(write.mock.calls[1]![0].revision).toBe(2)
  expect(slot.revision).toBe(3)
  expect(progress.stats()).toMatchObject({ unsaved: false, checkpoints: 2 })
  await vi.advanceTimersByTimeAsync(60000)
  expect(write).toHaveBeenCalledTimes(2)
})

test('a long coast records the advancing flight', async () => {
  const first = setup()
  await vi.advanceTimersByTimeAsync(60000)
  expect(first.write).toHaveBeenCalledOnce()
})

test('a coasting pilot sees that loading the save leaves the autopilot off', async () => {
  const { progress, ticks } = setup()
  const computer = { engaged: true, busy: false }
  Object.assign(ticks, { autopilot: computer })
  await vi.advanceTimersByTimeAsync(30000)
  expect(progress.status()).toBe('Autosaved on this device · Autopilot off on load')
  computer.engaged = false
  expect(progress.status()).toBe('Autosaved on this device')
})

test.each([
  'Visit log unavailable',
  'Wait for stable ground support',
  'Maximum 1,024 burns',
  'Choose increasing times in the future',
  'Enter finite burn components',
  'Enter a nonzero burn',
  'Unknown refusal',
])('no save promise for %s even during a hover or an Autopilot burn', (reason) => {
  const { ticks, progress, saveProblem } = setup({ hovering: true })
  saveProblem.mockReturnValue(reason)
  expect(progress.surveySave()).toBe('blocked')
  expect(progress.saveWhen()).toBe('')
  Object.assign(ticks, { autopilot: { busy: true, display: { phase: 'burning' } } })
  expect(progress.saveWhen()).toBe('')
  expect(progress.status()).toBe('Autosave waiting for safe flight')
})

test('only a real firing phase or station can name a checkpoint', async () => {
  const { ticks, progress, saveProblem, journal, snapshot } = setup()
  ticks.current = () => ({ time: 12, altitude: 400000 })
  saveProblem.mockReturnValue('Finish or abort the burn first')
  ticks.ship.hold = 'pilot'
  expect(progress.saveWhen()).toBe('')
  ticks.ship.hold = 'target'
  ticks.planning.display.guidance = { phase: 'burning' }
  expect(progress.saveWhen()).toBe('Saves after this burn')
  ticks.inGas = () => true
  expect(progress.saveWhen()).toBe('')
  ticks.inGas = () => false
  ticks.planning.display.guidance = null
  saveProblem.mockReturnValue('Close station controls or dock to resume autosaving')
  expect(progress.saveWhen()).toBe('')
  ticks.ports.display.port = {}
  expect(progress.saveWhen()).toBe('Dock or close to save')
  expect(progress.status()).toBe('Dock or close station controls to save')
  expect(progress.saveNotice()).toBe('')
  saveProblem.mockReturnValue('Flight has ended')
  ticks.endCause = 'Surface impact'
  expect(progress.surveySave()).toBe('ready')
  expect(progress.saveWhen()).toBe('')
  // Nothing more will be written, even if the last ticks changed the flight.
  ticks.ship.fuel--
  progress.observe()
  expect(progress.status()).toBe('Flight ended · Autosave stopped')
  // Nor can a wreck land to keep what it earned.
  snapshot.mockImplementation(() => {
    throw new Error('Flight has ended')
  })
  journal.discoveries = ['earth']
  progress.observe()
  await progress.flush()
  expect(progress.status()).toBe('Flight ended · Autosave stopped')
})

test('a promised save starts as soon as the burn lets go', async () => {
  const { ticks, progress, saveProblem, snapshot, write } = setup()
  ticks.ship.fuel--
  progress.observe()
  await progress.flush()
  const saved = write.mock.calls.length
  ticks.planning.display.guidance = { phase: 'burning' }
  saveProblem.mockReturnValue('Disengage the autopilot first')
  snapshot.mockImplementation(() => {
    throw new Error('Disengage the autopilot first')
  })
  ticks.ship.fuel--
  progress.observe()
  await vi.advanceTimersByTimeAsync(4000)
  expect(write).toHaveBeenCalledTimes(saved)
  // The leg can go on steering after its engine stops.
  ticks.planning.display.guidance = null
  progress.observe()
  expect(write).toHaveBeenCalledTimes(saved)
  saveProblem.mockReturnValue('')
  snapshot.mockImplementation(() => ({ target: 'earth' }) as unknown as FlightRecord)
  progress.observe()
  await vi.advanceTimersByTimeAsync(0)
  expect(write).toHaveBeenCalledTimes(saved + 1)
  expect(progress.stats().unsaved).toBe(false)
  // Later frames of the coast don't each start another.
  progress.observe()
  await vi.advanceTimersByTimeAsync(0)
  expect(write).toHaveBeenCalledTimes(saved + 1)
})

test('a snapshot failure after the checks pass stays amber until a verified retry', async () => {
  const { progress, snapshot, saveProblem, journal, ticks } = setup()
  snapshot.mockImplementationOnce(() => {
    throw new Error('Invalid snapshot')
  })
  ticks.ship.fuel--
  progress.observe()
  await progress.flush()
  expect(progress.surveySave()).toBe('blocked')
  expect(progress.status()).toBe('Autosave paused')
  saveProblem.mockReturnValue('Wait for touchdown or reach open space')
  expect(progress.saveWhen()).toBe('')
  journal.discoveries = ['earth']
  progress.observe()
  expect(progress.surveySave()).toBe('blockedWithRewards')
  saveProblem.mockReturnValue('')
  await progress.flush()
  expect(progress.surveySave()).toBe('ready')
})

test.each([
  ['Disengage the autopilot first', 'transfer', 'burning', 'Saves after this burn'],
  ['Autopilot is flying · Wait for the hover', 'descend', 'burning', 'Saves after this burn'],
  ['Autopilot is flying · Wait for the hover', 'descend', 'steering', 'Saves after landing'],
  [
    'Autopilot is hovering · Land or climb to orbit first',
    'descend',
    'steering',
    'Saves after landing',
  ],
  ['Autopilot is climbing · Wait for orbit', 'ascend', 'steering', 'Saves in open space'],
  ['Autopilot is climbing · Wait for orbit', 'descend', 'steering', 'Saves in open space'],
  ['Autopilot is climbing · Wait for orbit', 'ascend', 'burning', 'Saves after this burn'],
  ['Disengage the autopilot first', 'transfer', 'steering', ''],
])('checkpoint during %s (%s, %s)', (reason, program, phase, expected) => {
  const { ticks, progress, saveProblem } = setup()
  saveProblem.mockReturnValue(reason)
  ticks.current = () => ({ time: 12, altitude: 400000 })
  Object.assign(ticks, {
    autopilot: { engaged: true, busy: true, display: { phase, request: { program } } },
  })
  expect(progress.saveWhen()).toBe(expected)
})

test.each([
  'Wait for touchdown or reach open space',
  'Wait for touchdown or climb above high terrain',
  'Autosave resumes after landing or leaving the atmosphere',
])('surface checkpoint follows the direction of flight for %s', (reason) => {
  const { ticks, progress, saveProblem, slot } = setup()
  saveProblem.mockReturnValue(reason)
  const body = { kind: 'rocky', radius: 6.3e6 }
  const orbit = { periapsis: 6.2e6 }
  ticks.current = () => ({ time: 12, primary: { body }, orbit })
  expect(progress.saveWhen()).toBe('Saves after landing')
  ticks.ship.velocity.x = 3
  expect(progress.saveWhen()).toBe('Saves in open space')
  // A low orbit or a pass through thin air never touches down by itself.
  ticks.ship.velocity.x = 0
  orbit.periapsis = 6.31e6
  expect(progress.saveWhen()).toBe('Saves in open space')
  Object.assign(ticks.landing, { assisted: true, approaching: true })
  expect(progress.saveWhen()).toBe('Saves after landing')
  Object.assign(slot, { unreadable: true })
  expect(progress.surveySave()).toBe('storage')
  expect(progress.saveWhen()).toBe('')
  expect(progress.status()).toContain('Autosave unavailable')
})

test('entering a gas giant’s atmosphere never suggests landing to save', () => {
  const { ticks, progress, saveProblem } = setup()
  saveProblem.mockReturnValue('Autosave resumes after landing or leaving the atmosphere')
  ticks.current = () => ({
    time: 12,
    primary: { body: { kind: 'gas', radius: 6e7 } },
    orbit: { periapsis: 5e7 },
  })
  ticks.ship.velocity.x = -50
  expect(progress.saveWhen()).toBe('Saves in open space')
})

test.each([true, false])('automatic hover stays untouched with preview=%s', async (preview) => {
  const { ticks, progress, write, hide, autosave, saveProblem } = setup({ hovering: true, preview })
  saveProblem.mockReturnValue('Wait for touchdown or reach open space')
  ticks.ship.hold = 'target'
  ticks.ship.fuel--
  progress.observe()
  await vi.advanceTimersByTimeAsync(60000)
  hide()
  expect(write).not.toHaveBeenCalled()
  expect(autosave.write).not.toHaveBeenCalled()
  expect(progress.surveySave()).toBe('approach')
  expect(progress.status()).toBe('Saves after landing')
  ticks.landing.hovering = false
  progress.observe()
  expect(progress.surveySave()).toBe('blocked')
  expect(progress.status()).toBe('Saves after landing')
  saveProblem.mockReturnValue('')
  await progress.flush()
  expect(write).toHaveBeenCalledOnce()
})

test('a survey during a hover needs a landing, then a verified write', async () => {
  const { progress, ticks, journal, saveProblem, snapshot, write } = setup({ hovering: true })
  saveProblem.mockReturnValue('Wait for touchdown or climb above high terrain')
  snapshot.mockImplementationOnce(() => {
    throw new Error(saveProblem())
  })
  journal.discoveries = ['earth']
  progress.observe()
  await vi.advanceTimersByTimeAsync(0)
  expect(write).not.toHaveBeenCalled()
  expect(progress.surveySave()).toBe('landingWithRewards')
  expect(progress.status()).toContain('Land or reach open space')
  expect(progress.status()).toContain('Settle')
  expect(progress.leaveWarning()).toContain('Settle')
  expect(progress.leaveWarning()).not.toMatch(/wait for touchdown/i)
  ticks.ship.landed = true
  saveProblem.mockReturnValue('Wait for stable ground support')
  expect(progress.surveySave()).toBe('blockedWithRewards')
  saveProblem.mockReturnValue('')
  expect(progress.surveySave()).toBe('pending')
  await progress.flush()
  expect(progress.surveySave()).toBe('ready')
})

test.each([
  [
    'descend',
    'coasting',
    'Coast to braking',
    'Keep Autopilot on. At hover, choose Autopilot → Climb to orbit',
  ],
  ['descend', 'steering', 'Descent', 'Climb to orbit'],
  ['descend', 'steering', 'Climb to orbit', 'Keep Autopilot on'],
  ['ascend', 'steering', 'Climb to orbit', 'Keep Autopilot on'],
  ...['transfer', 'altitude', 'plane', 'circularize', 'plan', 'descend', 'ascend'].map(
    (program) => [program, 'burning', 'Burn', 'Keep Autopilot on'] as const,
  ),
] as const)(
  'the save status and switch agree during %s %s %s',
  async (program, phase, label, instruction) => {
    const { progress, ticks, journal, saveProblem, snapshot } = setup()
    const display = { title: program, request: { program }, phase, label }
    const pilot = { engaged: true, busy: phase !== 'coasting', display }
    Object.assign(ticks, { autopilot: pilot })
    if (!pilot.busy) {
      ticks.current = () => ({ time: 12, altitude: 12000, reliefBound: 13900 })
      saveProblem.mockReturnValue('Wait for touchdown or climb above high terrain')
    } else saveProblem.mockReturnValue('Disengage the autopilot first')
    snapshot.mockImplementation(() => {
      throw new Error(saveProblem())
    })
    journal.discoveries = ['moon']
    progress.observe()
    await progress.flush()
    expect(progress.leaveWarning()).toContain(instruction)
    expect(progress.leaveWarning()).not.toMatch(/disengage|cut thrust/i)
    expect(progress.status()).toContain(instruction)
    pilot.busy = false
    saveProblem.mockReturnValue('')
    expect(progress.leaveWarning()).toBe('')
  },
)

test('a walk, turn and boarding all reach the same per-mode archive', async () => {
  const { progress, ticks, write } = setup()
  const walker = { distance: 0, heading: 0 }
  Object.assign(ticks.landing.field, { display: { walker } })
  progress.observe()
  await progress.flush()
  walker.heading = 1
  progress.observe()
  await vi.advanceTimersByTimeAsync(4100)
  Object.assign(ticks.landing.field, { display: null })
  progress.observe()
  await progress.flush()
  expect(write).toHaveBeenCalledTimes(3)
})

test('a stable landing, survey, docking or mission writes immediately and retries only when safe', async () => {
  const { progress, ticks, journal, write, snapshot, player } = setup()
  for (const change of [
    () => (journal.discoveries = []),
    () => (ticks.ship.landed = true),
    () => (ticks.ports.log = {}),
    () => ticks.missions.revision++,
  ]) {
    change()
    progress.observe()
    await vi.advanceTimersByTimeAsync(0)
  }
  progress.observe()
  expect(write).toHaveBeenCalledTimes(4)
  snapshot.mockImplementationOnce(() => {
    throw Error('In the atmosphere')
  })
  ticks.ship.landed = false
  progress.observe()
  await vi.advanceTimersByTimeAsync(0)
  expect(write).toHaveBeenCalledTimes(4)
  await vi.advanceTimersByTimeAsync(2100)
  expect(write).toHaveBeenCalledTimes(5)
  player.current.mockReturnValue(false)
  ticks.missions.revision++
  progress.observe()
  await progress.flush()
  expect(write).toHaveBeenCalledTimes(5)
})

test('a recovery is verified automatically and an unrelated reserved copy is never cleared', async () => {
  const { progress, autosave, write, ticks } = setup({ recovered: 'claimed' })
  expect(autosave.claim).toHaveBeenCalledWith('claimed', 'sol')
  expect(autosave.write).not.toHaveBeenCalled()
  await progress.flush()
  expect(write).toHaveBeenCalledOnce()
  expect(autosave.clear).toHaveBeenCalledWith('sol')
  autosave.reserved = 'existing'
  ticks.ship.landed = true
  progress.observe()
  await progress.flush()
  expect(write).toHaveBeenCalledTimes(2)
  expect(autosave.clear).toHaveBeenCalledOnce()
})

test('two tabs recovering one arrival can refresh only the copy they claimed', async () => {
  const { progress, autosave, write, ticks, hide } = setup({ recovered: 'claimed' })
  hide()
  expect(autosave.write).not.toHaveBeenCalled()
  ticks.nav.target = 'mars'
  hide()
  const commit = write.mock.calls[0]![4]!.commitId
  expect(commit).not.toBe('source')
  expect(autosave.write).toHaveBeenCalledWith({ target: 'mars' }, 1, false, commit, 'source', {})
  await progress.flush()
  expect(autosave.clear).toHaveBeenCalledOnce()
})

test('a newly adopted scene protects its first save before verification or page exit', async () => {
  const { progress, autosave, snapshot, write, hide } = setup({ checkpoint: true })
  const [parent, record, , , options] = write.mock.calls[0]!
  expect(options?.commitId).toBeTruthy()
  expect(autosave.write).toHaveBeenCalledBefore(write)
  expect(autosave.write).toHaveBeenCalledWith(
    record,
    parent.revision,
    false,
    options!.commitId,
    undefined,
    {},
  )
  expect(autosave.clear).not.toHaveBeenCalled()
  hide()
  expect(snapshot).toHaveBeenCalledOnce()
  expect(autosave.write).toHaveBeenCalledOnce()
  await progress.flush()
  expect(write).toHaveBeenCalledOnce()
  expect(autosave.clear).toHaveBeenCalledWith('sol')
})

test('a new scene leaves a reserved interruption with its original flight', async () => {
  const { progress, autosave, write, hide, failed } = setup({
    checkpoint: true,
    reserved: 'existing',
    writeDelay: 2000,
  })
  hide()
  await vi.advanceTimersByTimeAsync(2000)
  await progress.flush()
  expect(failed).not.toHaveBeenCalled()
  expect(write).toHaveBeenCalledOnce()
  expect(autosave.write).not.toHaveBeenCalled()
  expect(autosave.clear).not.toHaveBeenCalled()
})

test('an unavailable recovery check warns only while the adoption save is pending', async () => {
  const { progress, autosave, failed } = setup({
    checkpoint: true,
    reserved: 'unavailable',
    writeDelay: 2000,
  })
  await vi.advanceTimersByTimeAsync(1000)
  expect(failed).toHaveBeenCalledExactlyOnceWith('Recovery unavailable · check browser storage')
  expect(progress.status()).toBe('Recovery unavailable · check browser storage')
  expect(autosave.write).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1000)
  expect(progress.status()).toBe('Autosaved on this device')
  expect(autosave.clear).not.toHaveBeenCalled()
})

test('a prompt verified adoption needs no delayed recovery warning', async () => {
  const { progress, failed } = setup({ checkpoint: true, reserved: 'unavailable' })
  await progress.flush()
  await vi.advanceTimersByTimeAsync(5000)
  expect(progress.status()).toBe('Autosaved on this device')
  expect(failed).not.toHaveBeenCalled()
})

test.each(['pagehide', 'beforeunload', 'edit', 'continue', 'no write'])(
  'a recovery key reserved at launch leaves the right receipt on %s',
  async (event) => {
    const { progress, autosave, write, ticks } = setup({ reserved: 'existing' })
    const state = {
      pendingStart: 'mode=sol',
      ...(event === 'continue' && { startCommit: { continued: 'selected' } }),
    }
    const history = { state, replaceState: vi.fn() }
    vi.stubGlobal('history', history)
    Object.assign(window, { history })
    ticks.nav.target = 'mars'
    progress.observe()
    const saving = event === 'no write' ? undefined : progress.flush()
    if (event === 'edit') ticks.nav.target = 'moon'
    if (event === 'beforeunload') window.dispatchEvent(new Event('beforeunload'))
    else progress.preserve()
    progress.dispose()
    await saving
    expect(autosave.write).not.toHaveBeenCalled()
    expect(autosave.clear).not.toHaveBeenCalled()
    if (event === 'pagehide' || event === 'beforeunload') {
      const commitId = write.mock.calls[0]![4]!.commitId
      expect(commitId).toBeTruthy()
      expect(history.replaceState).toHaveBeenCalledExactlyOnceWith(
        { ...state, startCommit: commitId },
        '',
      )
    } else expect(history.replaceState).not.toHaveBeenCalled()
  },
)

test('an edit during the first save can refresh only the arrival it follows', async () => {
  const { progress, autosave, write, ticks, hide } = setup({ checkpoint: true })
  const arrival = write.mock.calls[0]![4]!.commitId
  ticks.nav.target = 'mars'
  hide()
  expect(autosave.write).toHaveBeenLastCalledWith(
    { target: 'mars' },
    1,
    false,
    arrival,
    arrival,
    {},
  )
  await progress.flush()
  const next = write.mock.calls[1]![4]!.commitId
  expect(next).not.toBe(arrival)
  expect(autosave.write).toHaveBeenLastCalledWith({ target: 'mars' }, 2, false, next, arrival, {})
  expect(autosave.clear).toHaveBeenCalledOnce()
})

test('a hidden tab captures a synchronous fallback and a newer edit wins over an earlier delayed commit', async () => {
  const { progress, ticks, write, slot, autosave, hide } = setup()
  let finish!: (header: SlotHeader) => void
  write.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  ticks.nav.target = 'moon'
  progress.observe()
  const pending = progress.flush()
  ticks.nav.target = 'mars'
  progress.observe()
  hide()
  expect(write).toHaveBeenCalledOnce()
  const commitId = write.mock.calls[0]![4]!.commitId
  expect(commitId).toBeTruthy()
  expect(autosave.write).toHaveBeenCalledWith({ target: 'mars' }, 1, false, commitId, undefined, {})
  finish({ ...slot.header, revision: 2 })
  await pending
  expect(write).toHaveBeenCalledTimes(2)
  expect(write.mock.calls[1]![0].revision).toBe(2)
  expect(write.mock.calls[1]![1]).toMatchObject({ target: 'mars' })
  const nextId = write.mock.calls[1]![4]!.commitId
  expect(nextId).not.toBe(commitId)
  expect(autosave.write).toHaveBeenLastCalledWith(
    { target: 'mars' },
    2,
    false,
    nextId,
    commitId,
    {},
  )
  expect(autosave.clear).toHaveBeenCalledOnce()
  expect(slot.revision).toBe(3)
})

test.each(['during commit', 'after hiding'])(
  'pagehide without beforeunload remembers the active replacement %s',
  async (timing) => {
    const { ticks, progress, autosave, write, hide, slot } = setup()
    const state = { pendingStart: 'mode=sol', flightStarted: true }
    const history = { state, replaceState: vi.fn() }
    vi.stubGlobal('history', history)
    Object.assign(window, { history })
    slot.replacing = true
    write.mockImplementationOnce(async (parent) => {
      progress.preserve()
      progress.dispose()
      return { ...parent, revision: parent.revision + 1 }
    })
    ticks.nav.target = 'mars'
    progress.observe()
    if (timing === 'after hiding') hide()
    expect(history.replaceState).not.toHaveBeenCalled()
    await progress.flush()
    const commitId = write.mock.calls[0]![4]!.commitId
    expect(commitId).toBeTruthy()
    expect(autosave.write).toHaveBeenCalledExactlyOnceWith(
      { target: 'mars' },
      1,
      true,
      commitId,
      undefined,
      {},
    )
    expect(history.replaceState).toHaveBeenCalledExactlyOnceWith(
      { ...state, startCommit: commitId },
      '',
    )
  },
)

test.each(['beforeunload', 'pagehide', 'stale', 'disposed', 'changed pilot', 'later edit'])(
  'losing the recovery insert during a hidden save handles %s without replacing the winner',
  async (event) => {
    const { ticks, progress, autosave, write, hide, player } = setup()
    const state = { pendingStart: 'mode=sol' }
    const history = { state, replaceState: vi.fn() }
    vi.stubGlobal('history', history)
    Object.assign(window, { history })
    // The hidden edit can still commit to its own slot while another
    // tab wins the first insert into the shared recovery key.
    autosave.write.mockResolvedValueOnce(false)
    let finish!: (header: SlotHeader) => void
    write.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    ticks.nav.target = 'mars'
    hide()
    const saving = progress.flush()
    const [parent, , , , options] = write.mock.calls[0]!
    autosave.reserved = 'existing'
    if (event === 'stale') progress.inspected({ ...parent, revision: parent.revision + 1 })
    if (event === 'disposed') progress.dispose()
    if (event === 'changed pilot') player.current.mockReturnValue(false)
    if (event === 'later edit') ticks.nav.target = 'moon'
    if (event === 'beforeunload') window.dispatchEvent(new Event('beforeunload'))
    else progress.preserve()
    progress.dispose()
    finish({ ...parent, revision: parent.revision + 1 })
    await saving
    expect(autosave.write).toHaveBeenCalledOnce()
    expect(autosave.clear).not.toHaveBeenCalled()
    if (event === 'beforeunload' || event === 'pagehide') {
      expect(options?.commitId).toBeTruthy()
      expect(history.replaceState).toHaveBeenCalledExactlyOnceWith(
        { ...state, startCommit: options!.commitId },
        '',
      )
    } else expect(history.replaceState).not.toHaveBeenCalled()
  },
)

test('a hidden tab reserves the commit before starting the write', async () => {
  const { ticks, progress, autosave, write, hide } = setup()
  ticks.nav.target = 'moon'
  progress.observe()
  hide()
  progress.preserve()
  expect(autosave.write).toHaveBeenCalledOnce()
  const commitId = write.mock.calls[0]![4]!.commitId
  expect(commitId).toBeTruthy()
  expect(autosave.write).toHaveBeenCalledWith({ target: 'moon' }, 1, false, commitId, undefined, {})
  await progress.flush()
  expect(autosave.clear).toHaveBeenCalledOnce()
})

test('a failed write stays dirty and warns once, then succeeds after storage returns', async () => {
  const { progress, ticks, write, failed } = setup()
  write.mockRejectedValueOnce(Error('quota')).mockRejectedValueOnce(Error('quota'))
  ticks.nav.target = 'mars'
  progress.observe()
  await progress.flush()
  await progress.flush()
  expect(failed).toHaveBeenCalledOnce()
  expect(progress.stats()).toMatchObject({ unsaved: true, checkpoints: 0 })
  expect(progress.surveySave()).toBe('storage')
  await vi.advanceTimersByTimeAsync(10000)
  expect(progress.stats()).toMatchObject({ unsaved: false, checkpoints: 1 })
  expect(progress.surveySave()).toBe('ready')
})

test('a blocked backup warns that Export cannot include new progress', async () => {
  const { progress, ticks, slot, write, autosave } = setup()
  slot.replacing = true
  write.mockRejectedValueOnce(new BackupPreservationError())
  ticks.nav.target = 'mars'
  progress.observe()
  await progress.flush()
  expect(progress.status()).toMatch(/previous local save.*Export.*last saved flight.*unsaved/)
  expect(progress.stats()).toMatchObject({ unsaved: true, checkpoints: 0 })
  expect(slot).toMatchObject({ revision: 1, replacing: true })
  expect(autosave.clear).not.toHaveBeenCalled()
})

test('an intervening import or a newer tab stops further autosaves from the stale flight', async () => {
  const { progress, ticks, write, slot, failed, autosave, hide } = setup()
  write.mockRejectedValueOnce(new ArchiveConflict())
  ticks.nav.target = 'mars'
  progress.observe()
  await progress.flush()
  ticks.missions.revision++
  progress.observe()
  await vi.advanceTimersByTimeAsync(60000)
  hide()
  expect(write).toHaveBeenCalledOnce()
  expect(autosave.write).not.toHaveBeenCalled()
  expect(slot.revision).toBe(1)
  expect(failed).toHaveBeenCalledOnce()
  expect(progress.status()).toMatch(/Another flight changed/)
  expect(progress.surveySave()).toBe('stale')
})

test('time passing at high warp reaches both a pause and an immediate exit', async () => {
  const { ticks, progress, write, autosave, slot } = setup()
  ticks.current = () => ({ time: 250000 })
  ticks.nav.paused = true
  progress.observe()
  await progress.flush()
  expect(write).toHaveBeenCalledOnce()
  ticks.nav.paused = false
  ticks.current = () => ({ time: 400000 })
  slot.replacing = true
  progress.preserve()
  expect(autosave.write).toHaveBeenCalledWith(
    { target: 'earth' },
    2,
    true,
    expect.any(String),
    undefined,
    {},
  )
})

test('closing the menu during a slow autosave leaves a single durable write in flight', async () => {
  const { ticks, progress, write, slot, player } = setup()
  let finish!: (value: SlotHeader) => void
  write.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  ticks.nav.target = 'moon'
  ticks.nav.paused = true
  progress.observe()
  const closing = new AbortController()
  const menu = progress.wait(closing.signal)
  closing.abort()
  await expect(menu).rejects.toMatchObject({ name: 'AbortError' })
  expect(write.mock.calls[0]![3].aborted).toBe(false)
  finish({ ...slot.header, revision: 2 })
  await progress.flush()
  expect(player.flushSync).toHaveBeenCalled()
  expect(write).toHaveBeenCalledOnce()
  expect(slot.revision).toBe(2)
})

test('an unsafe paused landing retries once after unpause, even with no new input', async () => {
  const { ticks, progress, write, snapshot } = setup()
  snapshot.mockImplementationOnce(() => {
    throw new Error('Still settling')
  })
  ticks.ship.landed = true
  ticks.nav.paused = true
  progress.observe()
  await progress.flush()
  expect(snapshot).toHaveBeenCalledOnce()
  expect(write).not.toHaveBeenCalled()
  ticks.nav.paused = false
  progress.observe()
  await vi.advanceTimersByTimeAsync(1000)
  expect(write).toHaveBeenCalledOnce()
  expect(progress.stats().unsaved).toBe(false)
})
