/// <reference types="vite/client" />
// Private Vite composition. Repeat C907's seed-42 flight through two jumps.
import { createJobs, createRandom, createInput, defaultSettings } from '../../src/core'
import type { Action, Mode, Payload, VoyageRecord } from '../../src/core/contracts'
import { createTicks } from '../../src/flight/ticks'
import { createProgression, indexHistory, indexRecords, readHistory } from '../../src/game'
import { createOrbitStepper } from '../../src/physics'
import { createPilot } from '../../src/ship'
import { createJournal, type JournalSample } from '../../src/ui'
import { createVoyage } from '../../src/universe'

const params = new URLSearchParams(location.search)
const mode = (params.get('mode') ?? 'sol') as Mode
const journey = '/tools/game/field-guide/journey.mjs'
const { record } = (await (
  await import(/* @vite-ignore */ journey)
).run({ mode, reload: false })) as { record: { voyage: VoyageRecord } }
const jobs = createJobs(
  () =>
    new Worker(new URL('../../src/workers/stars.worker.ts', import.meta.url), { type: 'module' }),
)
const lifetime = new AbortController()
const { signal } = lifetime
const voyage = await createVoyage(mode, 42, createRandom(42), jobs, signal)
const { snapshot } = record.voyage
const verified = await readHistory(
  params.has('legacy') ? snapshot : record.voyage,
  voyage.authority,
  signal,
)
const game = createProgression(mode, 42, verified.record.snapshot.journal)
const destination = await voyage.resolve(snapshot.system.id, signal)
const stepper = () => createOrbitStepper(voyage.system(destination!.star), { height: () => 0 })
const ticks = createTicks(
  structuredClone(snapshot.ship),
  snapshot.time,
  stepper(),
  stepper(),
  createPilot(),
  game.journal.upgrades.engine,
)
ticks.pause(true)
const host = document.querySelector('main')!
const canvas = document.querySelector('canvas')!
host.classList.toggle('safe', params.has('safe'))
const actions: Action[] = []
const input = createInput(canvas, (a) => actions.push(a), defaultSettings())
const reads: string[] = []
let aborted = 0
let release: (() => void) | undefined
let hold = params.has('hold')
let fail = false
const resolve: JournalSample['resolve'] = async (id, request) => {
  reads.push(id)
  request.addEventListener('abort', () => aborted++, { once: true })
  if (fail) throw Error('Network unavailable')
  const body = await voyage.body(id, request)
  if (!body) return null
  const star = body.kind === 'star' ? await voyage.authority.star(id, request) : null
  // Deliberately simulate a late, uncancellable result after the authoritative read.
  if (hold) {
    hold = false
    await new Promise<void>((done) => {
      release = done
    })
  }
  return star ? { body, star } : { body }
}
let sample: JournalSample = {
  records: indexRecords(game.journal),
  history: indexHistory(verified),
  resolve,
  notice: '',
  panel: params.has('upgrades') ? 'upgrades' : 'codex',
}
function publish(patch: Partial<JournalSample>) {
  sample = { ...sample, ...patch }
  panel.update(sample)
}
canvas.focus()
const panel = createJournal(host, (action) => {
  actions.push(action)
  if (action.type === 'panel') return panel.dispose()
  const outcome = game.act(action, ticks.current())
  publish({
    notice: outcome.message,
    records: outcome.accepted ? indexRecords(game.journal) : sample.records,
  })
})
panel.update(sample)
const fixture = {
  actions,
  reads,
  stats: () => ({ ...panel.stats(), aborted, held: !!release }),
  release() {
    release?.()
    release = undefined
  },
  hold() {
    hold = true
  },
  fail: (value: boolean) => {
    fail = value
  },
  reject: () => game.dispose(),
  replace: () => publish({ records: indexRecords(game.journal) }),
  equipment: (merit: number, payload: Payload) =>
    publish({ merit, outfit: { finish: 'ivory', payload } }),
  busy: (busy: boolean) => publish({ busy }),
  maximum() {
    // Synthetic scale only. Do not claim these IDs resolve or belong to the journey.
    const visited = Array.from({ length: 65536 }, (_, i) => 'test/' + i)
    const discoveries = visited.map((bodyId, i) => ({
      bodyId,
      name: 'Find ' + i,
      time: i,
      first: true,
    }))
    const before = performance.now()
    const records = indexRecords({
      ...game.journal,
      mode: 'sol',
      cooldown: 0,
      upgrades: { engine: 0, jump: 0, scanner: 0, shield: 0 },
      visited,
      discoveries,
      sampled: visited,
      data: 4 * visited.length,
      resources: 2 * visited.length,
    })
    const indexed = performance.now()
    sample = { records, resolve, notice: '' }
    panel.update(sample)
    const mounted = performance.now()
    for (let i = 0; i < 3600; i++) panel.update(sample)
    return {
      indexMs: indexed - before,
      updateMs: mounted - indexed,
      idle3600Ms: performance.now() - mounted,
      nodes: host.querySelectorAll('*').length,
      ...panel.stats(),
    }
  },
  dispose() {
    panel.dispose()
    panel.dispose()
    panel.update({ ...sample })
  },
}
Object.assign(window, { journalFixture: fixture })
export type JournalFixture = typeof fixture
window.addEventListener('pagehide', () => {
  panel.dispose()
  lifetime.abort()
  input.dispose()
  ticks.dispose()
  game.dispose()
  voyage.dispose()
  jobs.dispose()
})
