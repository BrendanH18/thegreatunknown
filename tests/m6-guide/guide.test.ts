import { afterEach, expect, it, vi } from 'vitest'
import { createRandom, defaultSettings } from '../../src/core'
import type { Mode, Panel } from '../../src/core/contracts'
import { createActions } from '../../src/flight/actions'
import { arrivalTime } from '../../src/flight/arrival'
import type { Passage } from '../../src/flight/journey'
import { insertion } from '../../src/flight/journeyOrbit'
import { connectJourney } from '../../src/flight/journeyPanels'
import { mountSurvey, readSurvey } from '../../src/flight/surveyGuide'
import { createTicks } from '../../src/flight/ticks'
import { createProgression } from '../../src/game'
import { createOrbitStepper } from '../../src/physics'
import { createPilot } from '../../src/ship'
import { createFlightMenu } from '../../src/ui'
import { closedEditor } from '../../src/ui/lesson'
import { starsJob } from '../../src/universe/stars.worker'
import { createVoyage } from '../../src/universe/voyage'

// Delay the real panel controller's archive read. Only its DOM sinks are
// replaced here. The browser journey checks the mounted menu and focus.
vi.mock('../../src/ui', () => ({ createFlightMenu: vi.fn() }))
vi.mock(import('../../src/flight/surveyGuide'), async (original) => ({
  ...(await original()),
  mountSurvey: vi.fn(),
}))
const cleanup: (() => void)[] = []
afterEach(() => {
  for (const dispose of cleanup.splice(0).reverse()) dispose()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function flight(mode: Mode = 'sol', away = false) {
  const seed = away ? 0 : 42
  const noop = { stats: () => ({}), dispose() {} }
  const voyage = await createVoyage(
    mode,
    seed,
    createRandom(seed),
    { ...noop, submit: async (job) => starsJob(job) },
    new AbortController().signal,
  )
  cleanup.push(voyage.dispose)
  const entry = (await voyage.resolve(away ? 'gen/1/11,0,1/1' : voyage.home.id))!
  const system = voyage.system(entry.star)
  const ship = insertion(system, entry)
  const game = createProgression(mode, seed)
  const stepper = () => createOrbitStepper(system, { height: () => 0 })
  const t = createTicks(
    ship,
    arrivalTime,
    stepper(),
    stepper(),
    createPilot(),
    game.journal.upgrades.engine,
  )
  const actions = createActions(t, {
    game,
    campaign: { live: true },
    isolated: false,
    settings: defaultSettings(),
    audio: { ...noop, async unlock() {}, update() {}, cue() {} },
    input: { ...noop, read() {}, rebind() {} },
    focus() {},
    store: () => false,
    diagnostics: () => ({}),
  })
  cleanup.push(actions.dispose)
  const session = actions.present(1, 0)
  const problem = vi.fn(() => '')
  const read = (request?: ReturnType<typeof readSurvey>, owner = voyage) =>
    readSurvey(t, game, session, owner, problem, request)
  const menu = () => actions.dispatch({ type: 'panel', panel: 'menu' })
  return { voyage, system, ship, t, game, actions, session, read, problem, menu }
}

it('samples the committed selection, preserves a manual pause and never steers or pays', async () => {
  const { actions, game, t, session, read, menu, problem } = await flight()
  actions.dispatch({ type: 'target', id: 'moon' })
  const before = structuredClone({ ship: t.ship, journal: game.journal })
  expect(session.flight.target?.body.id).toBe('earth')
  const request = read()
  expect(request).toMatchObject({ target: 'moon', hint: { title: 'Select Earth' } })
  expect(read(request)).toBeUndefined()
  menu()
  expect(read()).toBeUndefined()
  expect(read(request)).toEqual(request)
  expect({ ship: t.ship, journal: game.journal }).toEqual(before)
  expect(t.nav.target).toBe('moon')
  problem.mockReturnValueOnce('Visit log unavailable')
  expect(read(request)).toBeUndefined()
  t.select('earth')
  expect(read(request)).toBeUndefined()
  actions.dispatch({ type: 'panel', panel: 'flight' })
  actions.dispatch({ type: 'pause' })
  const paused = read()
  expect(paused?.hint?.title).toBe('Review flight when ready')
  menu()
  expect(read(paused)).toEqual(paused)
  actions.dispatch({ type: 'panel', panel: 'flight' })
  expect(t.nav.paused).toBe(true)
})

it.each([0, 60])('reports a cancelled scan after %i ticks without inventing credit', async (n) => {
  const { actions, game, read, menu } = await flight()
  actions.dispatch({ type: 'scan' })
  for (let i = 0; i < n; i++) {
    actions.step(1 / 60)
    actions.present(1, 1 / 60)
  }
  expect(game.scanProgress > 0).toBe(n > 0)
  const request = read()
  expect(request?.hint?.title).toBe('Monitor the scan')
  menu()
  expect(game.stats().scanning).toBe('')
  expect(read(request)).toMatchObject({ hint: null, scanning: true })
  expect(game.journal.discoveries).toEqual([])
  actions.dispatch({ type: 'panel', panel: 'flight' })
  expect(read()?.hint?.title).toBe('Scan Earth')
})

it('authenticates the generated start, journal and voyage again at display', async () => {
  const { actions, t, game, session, voyage, read, menu, problem } = await flight('unknown')
  const request = read()
  expect(request?.hint).toMatchObject({ title: 'Scan World 1', targetId: t.ship.frameId })
  const { authority } = voyage
  for (const change of [{ seed: 43 }, { mode: 'sol' as const }, { homeId: 'sun' }])
    expect(read(undefined, { ...voyage, authority: { ...authority, ...change } })).toBeUndefined()
  const other = await flight('unknown')
  expect(readSurvey(t, game, other.session, voyage, problem)).toBeUndefined()
  menu()
  other.menu()
  expect(read(request)).toEqual(request)
  expect(read(request, other.voyage)).toBeUndefined()
  expect(readSurvey(t, other.game, other.session, voyage, problem, request)).toBeUndefined()
  expect(
    readSurvey({ ...t, contact: true }, game, session, voyage, problem, request),
  ).toBeUndefined()
  expect(
    readSurvey({ ...t, destroyed: true }, game, session, voyage, problem, request),
  ).toBeUndefined()
  problem.mockImplementationOnce(() => {
    throw Error('Authority unavailable')
  })
  expect(read(request)).toBeUndefined()
  t.pause(false)
  expect(read(request)).toBeUndefined()
  actions.step(1 / 60)
  t.pause(true)
  expect(read(request)).toBeUndefined()
})

it('keeps Sandbox out of campaigns and the Earth invitation out of a distant Sol visit', async () => {
  const sandbox = await flight('sandbox')
  expect(sandbox.read()).toBeUndefined()
  expect(sandbox.actions.lesson).toBeUndefined()
  const away = await flight('sol', true)
  expect(away.actions.lesson!(closedEditor)).toBeNull()
  expect(away.actions.lesson!(closedEditor, 'replay')).toBeNull()
  const local = await flight()
  expect(local.actions.lesson!(closedEditor)).toBe('offer')
  expect(local.actions.lesson!(closedEditor, 'replay')).toMatchObject({ stage: 'scan' })
  local.ship.frameId = 'moon'
  expect(local.actions.lesson!(closedEditor)).toMatchObject({ stage: 'unsafe' })
  expect(local.actions.lesson!(closedEditor, 'dismiss')).toBeNull()
})

async function panels() {
  const doc = Object.assign(new EventTarget(), { hidden: false })
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', doc)
  const { voyage, system, ship, actions, t, game } = await flight()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const source = { ...voyage }
  const archive: Pick<Passage['archive'], 'assessSlot' | 'inspect'> = {
    async assessSlot() {
      await gate
      return { kind: 'missing' as const }
    },
    async inspect(mode: Mode) {
      return { mode, revision: 0, seed: null, time: null }
    },
  }
  const root = { hidden: false, isConnected: true } as HTMLElement
  const passage = {
    generation: 1,
    system,
    ship,
    voyage: source,
    time: arrivalTime,
    archive,
  } as Passage
  const menu = { update: vi.fn(), dispose: vi.fn(), stats: () => ({}) }
  const guide = { update: vi.fn(), dispose: vi.fn() }
  vi.mocked(createFlightMenu).mockReturnValue(menu)
  vi.mocked(mountSurvey).mockReturnValue(guide)
  const journey = connectJourney(
    root,
    passage,
    game,
    t,
    actions,
    {} as Parameters<typeof connectJourney>[5],
    actions.dispatch,
  )
  cleanup.push(release, journey.dispose)
  journey.adopt()
  function select(panel: Panel) {
    const action = { type: 'panel', panel } as const
    if (!journey.handle(action)) actions.dispatch(action)
  }
  const render = () => journey.update(actions.present(1, 0).panel)
  select('menu')
  render()
  expect(menu.update).toHaveBeenLastCalledWith(expect.objectContaining({ busy: true }))
  expect(mountSurvey).not.toHaveBeenCalled()
  return { select, render, release, journey, root, doc, source, passage, menu, guide, t }
}

const settled = () => new Promise<void>((resolve) => setImmediate(resolve))
it.each(['authority', 'lost', 'voyage', 'target', 'hidden', 'detached', 'replaced', 'disposed'])(
  'discards a late menu reading when %s',
  async (change) => {
    const { select, render, release, journey, root, source, passage, t } = await panels()
    if (change === 'authority') source.authority = { ...source.authority }
    if (change === 'lost') Object.defineProperty(source, 'authority', { value: undefined })
    if (change === 'voyage') passage.voyage = { ...source }
    if (change === 'target') t.select('moon')
    if (change === 'hidden') root.hidden = true
    if (change === 'detached') Object.assign(root, { isConnected: false })
    if (change === 'replaced') select('galaxy')
    if (change === 'disposed') journey.dispose()
    release()
    await settled()
    render()
    expect(mountSurvey).not.toHaveBeenCalled()
  },
)

it('withdraws on hide and refuses changed authority when the original menu resumes', async () => {
  const { release, guide, doc, source, menu, select, render } = await panels()
  release()
  await settled()
  expect(guide.update).toHaveBeenCalledWith(expect.objectContaining({ hint: expect.anything() }))
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  expect(guide.update).toHaveBeenLastCalledWith()
  source.authority = { ...source.authority, seed: 7 }
  doc.hidden = false
  doc.dispatchEvent(new Event('visibilitychange'))
  await settled()
  expect(guide.update).toHaveBeenLastCalledWith(undefined)
  expect(menu.update).toHaveBeenLastCalledWith(
    expect.objectContaining({ busy: false, canSave: true }),
  )
  select('flight')
  render()
  expect(guide.dispose).toHaveBeenCalledOnce()
})

it('honours closing and reopening with another target between two presentations', async () => {
  const { select, render, release, guide, t, menu } = await panels()
  select('flight')
  t.select('moon')
  select('menu')
  render()
  release()
  await settled()
  expect(menu.update).toHaveBeenLastCalledWith(expect.objectContaining({ busy: false }))
  expect(guide.update).toHaveBeenCalledWith(
    expect.objectContaining({
      target: 'moon',
      hint: expect.objectContaining({ title: 'Select Earth' }),
    }),
  )
})
