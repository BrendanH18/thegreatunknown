// Private Boat composition fixture. No app route or changes to the flight controller.
/* global Worker, AbortController, structuredClone, performance */
import { createJobs, createRandom } from '/src/core/index.ts'
import { arrivalTime, circularStart } from '/src/flight/arrival.ts'
import { createTicks } from '/src/flight/ticks.ts'
import {
  advanceHistory,
  createFlightArchive,
  createProgression,
  createSaveStore,
  indexHistory,
  indexRecords,
  loadRecords,
  quoteJump,
  readHistory,
} from '/src/game/index.ts'
import { createOrbitStepper } from '/src/physics/index.ts'
import { createPilot } from '/src/ship/index.ts'
import { createVoyage } from '/src/universe/index.ts'

const seed = 42
const generated = 'gen/1/11,0,0/0'
const hyg = 'hyg/16496'

function check(ok, message) {
  if (!ok) throw Error(message)
}

// Example for the root. Only the current selection can trigger lookups.
// Abort on a new selection, journal revision or replacement universe.
async function selected(records, voyage, id, signal) {
  signal.throwIfAborted()
  const row = records.entry(id)
  if (!row?.discovery) return row
  const body = await voyage.body(id, signal)
  if (!body) return row
  const star = body.kind === 'star' ? await voyage.authority.star(id, signal) : null
  signal.throwIfAborted()
  return records.entry(id, star ? { body, star } : { body })
}

function insert(system, body, time, engine, previous) {
  const ship = circularStart(body, time, 400000, 35, -79, 47)
  if (previous) {
    // Preserve the player's tank, dry mass, heat and integrity across handover.
    Object.assign(ship, {
      fuel: previous.fuel,
      dryMass: previous.dryMass,
      heat: previous.heat,
      integrity: previous.integrity,
    })
  }
  const stepper = () => createOrbitStepper(system, { height: () => 0 })
  const ticks = createTicks(ship, time, stepper(), stepper(), createPilot(), engine)
  const f = ticks.current()
  check(
    f.orbit.apoapsis !== null &&
      f.orbit.apoapsis < f.primary.soi &&
      f.orbit.periapsis > body.radius + (body.atmosphere?.top ?? 0),
    'Unsafe insertion',
  )
  return ticks
}

async function fly(mode, voyage, archive, signal) {
  const game = createProgression(mode, seed)
  const j = game.journal
  const { authority } = voyage
  const home = await voyage.resolve(voyage.home.id, signal)
  let system = voyage.system(home.star)
  const start = system.bodies.find((b) => b.id === (home.startId ?? 'earth'))
  let ticks = insert(system, start, arrivalTime, j.upgrades.engine)
  const events = []
  const route = []
  const act = (action) => game.act(action, ticks.current())
  const snapshot = () => ({
    version: 1,
    generatorVersion: 1,
    time: ticks.current().time,
    system: system.star,
    journal: j,
    ship: ticks.ship,
    targetId: ticks.nav.target,
    nodes: [],
  })
  function record(kind, bodyId) {
    events.push({
      sequence: events.length + 1,
      time: ticks.current().time,
      kind,
      systemId: system.star.id,
      bodyId,
    })
  }
  function coast(steps) {
    for (let k = 0; k < steps; k++) {
      ticks.tick(1 / 60, j.upgrades.engine)
      check(ticks.stats().reason === 'normal', 'Unexpected orbital boundary')
      const before = j.visited.length
      const surveys = j.discoveries.length
      game.advance(ticks.current(), 1 / 60)
      if (before !== j.visited.length) record('primary', j.visited.at(-1))
      if (surveys !== j.discoveries.length) record('discovery', j.discoveries.at(-1).bodyId)
    }
  }
  function rejected(action) {
    const before = JSON.stringify([j, ticks.ship])
    check(
      !act(action).accepted && JSON.stringify([j, ticks.ship]) === before,
      'Invalid action spent or changed state',
    )
  }
  function buy(item) {
    const { next } = indexRecords(j).upgrades.find((u) => u.item === item)
    if (!next?.affordable) return rejected({ type: 'upgrade', item })
    const { data, resources } = j
    check(
      act({ type: 'upgrade', item }).accepted &&
        j.upgrades[item] === next.level &&
        data - j.data === next.cost.data &&
        resources - j.resources === next.cost.resources,
      'Upgrade quote mismatch',
    )
  }
  async function survey() {
    const id = ticks.ship.frameId
    ticks.select(id)
    check(act({ type: 'scan' }).accepted, 'Scan refused')
    coast(240 / (1 + j.upgrades.scanner))
    check(
      j.discoveries.at(-1)?.bodyId === id && act({ type: 'collect' }).accepted,
      'Survey or sample failed',
    )
    rejected({ type: 'scan' })
    rejected({ type: 'collect' })
    const d = (await selected(indexRecords(j), voyage, id, signal)).discovery
    const body = ticks.current().primary.body
    check(
      d.first &&
        d.sampled &&
        d.timeTdbSeconds === ticks.current().time &&
        d.body.label === body.name &&
        d.body.composition === body.composition &&
        d.body.estimated.massKg === body.mass &&
        d.body.atmosphere?.pressurePa === body.atmosphere?.pressure,
      'Survey evidence mismatch',
    )
    if (body.kind === 'star') {
      check(
        d.star.catalogue.source === (id === hyg ? 'HYG observations' : 'generated') &&
          d.star.estimated.temperatureK === system.star.temperature &&
          d.star.label === system.star.name,
        'Missing stellar provenance',
      )
    } else if (route.length) {
      const number = route.length + 1
      const local = ticks.current().sources.map((source) => source.body.name)
      check(
        d.body.label === 'World 1' &&
          !local.includes(d.name) &&
          d.name === (local.includes('World ' + number) ? 'Survey ' : 'World ') + number,
        'Survey alias must distinguish two worlds with the same chart name',
      )
      const name = 'world 1'
      check(indexRecords(j).proposedName(id, name) === null, 'Duplicate alias preview')
      rejected({ type: 'rename', id, name })
    }
    route.push({
      id,
      label: d.body.label,
      alias: d.name,
      data: j.data,
      resources: j.resources,
      fuel: ticks.ship.fuel,
    })
  }
  async function jump(id) {
    const destination = await voyage.resolve(id, signal)
    check(destination?.available, 'Unresolved destination')
    const { star } = destination
    const next = voyage.system(star)
    // Sandbox exercises stellar facts in the gravity-only model. No stellar heating.
    const body = next.bodies[mode === 'sandbox' ? 0 : 1]
    const pending = insert(next, body, ticks.current().time, j.upgrades.engine, ticks.ship)
    pending.select(null)
    const quote = quoteJump(star, j, ticks.current())
    check(quote.blocked === null && quote.fuelKg === 500 / j.upgrades.jump, 'Wrong drive quote')
    const result = act({ type: 'jump', star })
    check(
      result.jump?.fuelKg === quote.fuelKg &&
        result.jump.cooldownSeconds === quote.afterJumpSeconds,
      'Jump quote mismatch',
    )
    pending.ship.fuel -= result.jump.fuelKg
    pending.refresh(j.upgrades.engine)
    ticks.dispose()
    ticks = pending
    system = next
    record('arrival', id)
    check(indexRecords(j).entry(id, { star }).discovery === null, 'Arrival granted survey')
    rejected({ type: 'jump', star: home.star })
    await survey()
  }
  const store = createSaveStore()
  try {
    const initial = await readHistory(
      {
        version: 2,
        snapshot: snapshot(),
        events: [],
        prefix: {
          source: 'new',
          time: arrivalTime,
          systemId: home.star.id,
          landedOn: null,
          visits: 0,
          discoveries: 0,
          completed: false,
        },
      },
      authority,
      signal,
    )
    buy('jump')
    await survey()
    const name = ' World 1 '
    const preview = indexRecords(j).proposedName(start.id, name)
    check(
      act({ type: 'rename', id: start.id, name }).accepted && j.discoveries[0].name === preview,
      'Alias mismatch',
    )
    buy('jump')
    await jump(generated)
    await store.save(snapshot())
    const legacy = await readHistory(await loadRecords(store, authority, signal), authority, signal)
    const boundary = events.length
    coast(Math.ceil(j.cooldown * 60))
    await jump(hyg)
    buy('jump')
    buy('scanner')
    const mixed = indexHistory(
      await advanceHistory(
        legacy,
        snapshot(),
        events.slice(boundary).map((e, i) => ({ ...e, sequence: i + 1 })),
        authority,
        signal,
      ),
    )
    check(
      mixed.entry(generated).visit.timeTdbSeconds === null &&
        mixed.entry(generated).recordedArrivals === 0 &&
        mixed.entry(route[1].id).surveySource === 'v1' &&
        mixed.entry(route[2].id).surveySource === 'event',
      'Legacy evidence changed',
    )
    const history = await advanceHistory(initial, snapshot(), events, authority, signal)
    const record = { version: 3, temperatureK: 300, shieldKg: 24, voyage: history.record }
    const header = await archive.write(
      await archive.inspect(mode, signal),
      record,
      authority,
      signal,
    )
    const bad = structuredClone(record)
    // Slot p2 is skipped by formation at this seed. Keep snapshot and event consistent.
    const fake = generated + '/disk/p2'
    check((await voyage.body(fake, signal)) === null, 'Expected a missing planet slot')
    bad.voyage.snapshot.journal.discoveries[1].bodyId = fake
    bad.voyage.snapshot.journal.sampled[1] = fake
    bad.voyage.events.filter((e) => e.kind === 'discovery')[1].bodyId = fake
    const refused = await archive.write(header, bad, authority, signal).then(
      () => false,
      (e) => e instanceof RangeError,
    )
    check(refused, 'Accepted an impossible discovery')
    return { route, record }
  } finally {
    store.dispose()
    ticks.dispose()
    game.dispose()
  }
}

export async function run({ mode, reload }) {
  const jobs = createJobs(() => new Worker('/src/workers/stars.worker.ts', { type: 'module' }))
  const signal = new AbortController().signal
  const archive = createFlightArchive()
  const voyage = await createVoyage(mode, seed, createRandom(seed), jobs, signal)
  try {
    if (!reload) return await fly(mode, voyage, archive, signal)
    const header = await archive.inspect(mode, signal)
    const record = await archive.read(header, voyage.authority, signal)
    const history = await readHistory(record.voyage, voyage.authority, signal)
    const evidence = indexHistory(history)
    const j = history.record.snapshot.journal
    const restored = createProgression(mode, seed, j)
    const records = indexRecords(restored.journal)
    restored.dispose()
    const start = performance.now()
    const rows = []
    for (const id of records.discoveredIds) {
      const row = await selected(records, voyage, id, signal)
      check(
        row.discovery.sampled &&
          row.discovery.body &&
          evidence.entry(id).surveySource === 'event' &&
          evidence.entry(id).firstRecordedLandingTdbSeconds === null,
        'Reload lost evidence',
      )
      rows.push(row)
    }
    const lookupMs = performance.now() - start
    const sandbox = mode === 'sandbox'
    const expectedFuel = 18000 - 500 / (sandbox ? 3 : 1) - 500 / (sandbox ? 3 : 1)
    check(
      header.revision === 1 &&
        record.voyage.snapshot.ship.fuel === expectedFuel &&
        records.data === (sandbox ? 12 : 4) &&
        records.resources === (sandbox ? 6 : 3) &&
        j.upgrades.jump === (sandbox ? 3 : 2) &&
        j.upgrades.scanner === (sandbox ? 3 : 1) &&
        rows.length === 3 &&
        rows[0].discovery.name === 'World 1' &&
        evidence.entry(generated).recordedArrivals === 1 &&
        evidence.entry(hyg).recordedArrivals === 1,
      'Unexpected balance or history after reload',
    )
    return { record, lookupMs, rows }
  } finally {
    archive.dispose()
    voyage.dispose()
    jobs.dispose()
  }
}
