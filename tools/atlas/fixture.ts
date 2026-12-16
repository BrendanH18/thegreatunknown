/// <reference types="vite/client" />
import type {
  Action,
  AtlasSample,
  AtlasQuery,
  AtlasBrowse,
  CreateAtlas,
  Star,
} from '../../src/core/contracts'
import { createRandom } from '../../src/core'
import { solarSystem } from '../../src/universe'
import { createCells } from '../../src/universe/cells'
import { loadCatalogue } from '../../src/universe/catalogue'
import { expectation } from '../../src/universe/density'
import { starsJob } from '../../src/universe/stars.worker'
import { createAtlas } from '../../src/ui'
import { centre } from '../../src/ui/atlas/geometry'

// Boat-only catalogue adapter. Drive W3's real cell handler inline.
const random = createRandom(508)
const sun = solarSystem().star
const hyg = await loadCatalogue(sun)
const stars: Star[] = []
for (let i = 0; i <= 120000; i++) {
  const star = hyg.byId(i ? 'hyg/' + i : 'sun')
  if (star) stars.push(star)
}
if (stars.length !== 4049) throw Error('Incomplete catalogue')
const cells = createCells(
  random,
  { submit: async (job) => starsJob(job), stats: () => ({}), dispose() {} },
  sun,
)
const visited = new Set(['sun', hyg.byName('Vega')[0]!.id])
const actions: Action[] = []
const mount: CreateAtlas<HTMLElement> = createAtlas
let atlas: ReturnType<typeof mount> | undefined
let revision = 0
const quote = {
  fuelKg: 500,
  availableKg: 840,
  cooldownSeconds: 0,
  afterJumpSeconds: 60,
  blocked: null as string | null,
}
const open = document.querySelector('button')!
let snapshot: AtlasSample
const state = {
  lookups: 0,
  waiting: false,
  fail: false,
  refused: false,
  selected: '',
  delay: false,
  throws: false,
}
const requests: AtlasQuery[] = []
const enabled = new URLSearchParams(location.search).has('browse')
const local = 'HYG within 100 ly of Sol · Sampled model beyond · Symbols enlarged'
function update(
  list: readonly Star[] | null = stars,
  version = ++revision,
  current = sun,
  browse: AtlasBrowse = { query: { kind: 'local' }, pages: 1, busy: false, request },
  description = list ? local : '',
) {
  const value: AtlasSample = Object.freeze({
    revision: version,
    current,
    stars: list && Object.freeze([...list]),
    visited,
    description,
    ...(enabled ? { browse } : {}),
    quote(id: string) {
      state.lookups++
      state.selected = id
      if (state.fail) throw new Error('Lookup failed')
      if (state.waiting) return null
      return Object.freeze({
        ...quote,
        blocked: id.startsWith('gen/') ? 'System unsupported' : quote.blocked,
      })
    },
  })
  if (version === revision) snapshot = value
  atlas?.update(value)
}
// Simulate the root's revision and supersession rules. Visits and cell
// pagination are synthetic. All rows come from the same seeded survey.
let pending: (() => void) | undefined
function request(query: AtlasQuery) {
  requests.push(query)
  if (state.throws) throw Error('Request refused')
  const pages =
    query.kind === 'cell' ? 3 : query.kind === 'visits' ? 2 : query.kind === 'nearby' ? 16 : 1
  const browse = { query, pages, busy: false, request }
  update(null, undefined, sun, { ...browse, busy: true }, 'Retrieving sample')
  const token = revision
  pending = () => {
    if (token !== revision || !atlas) return
    switch (query.kind) {
      case 'exact': {
        const row = stars.find((s) => s.id === query.id)
        if (!row) return update([], undefined, sun, browse, 'Star not found')
        return update([row], undefined, sun, { ...browse, focusId: row.id }, 'Exact match')
      }
      case 'nearby':
        return update(
          stars.slice(0, 4049).slice(query.page * 256, (query.page + 1) * 256),
          undefined,
          sun,
          browse,
          'HYG within 100 ly of Sol',
        )
      case 'regions':
        return update(stars.slice(-320), undefined, sun, browse, 'Sparse model · Sample only')
      case 'visits':
        return update(
          stars.filter((s) => visited.has(s.id)).slice(query.page * 16, (query.page + 1) * 16),
          undefined,
          sun,
          browse,
          'Visited systems',
        )
      case 'cell':
        return update(
          query.page === 1 ? [] : [stars.at(-1 - query.page)!],
          undefined,
          sun,
          browse,
          'Modelled neighbourhood',
        )
      case 'local':
        return update()
    }
  }
  if (!state.delay) pending()
}
function reject() {
  if (snapshot.browse)
    update([], undefined, sun, { ...snapshot.browse, busy: false }, 'Sample unavailable · Retry')
}
open.onclick = () => {
  atlas = mount(document.getElementById('hud')!, (action) => {
    if (action.type === 'jump' && state.refused) throw new Error('Rejected')
    actions.push(action)
    if (action.type === 'panel') {
      atlas?.dispose()
      atlas = undefined
    }
  })
  update()
}
open.focus()
open.click()

// Uniform disk proposals in the W3 mid-plane slab, thinned by expected
// counts (saturated in the core). One actual record per non-empty cell.
const draw = random.fork('sample')
const used = new Set<string>()
while (stars.length < 18000) {
  const a = draw.next() * Math.PI * 2,
    r = 5500 * Math.sqrt(draw.next())
  const x = r * Math.cos(a) - centre / 10,
    y = r * Math.sin(a),
    z = (draw.next() - 0.5) * 300
  const i = Math.floor(0.054875560416 * x + 0.494109427876 * y - 0.867666149019 * z)
  const j = Math.floor(0.993821379062 * x - 0.110990733417 * y - 0.000351589905 * z)
  const k = Math.floor(0.096476626128 * x + 0.86228587509 * y + 0.497147191716 * z)
  const key = [i, j, k].join(',')
  if (used.has(key) || draw.next() * 15 > expectation(i, j, k).mean || i * i + j * j + k * k <= 121)
    continue
  used.add(key)
  const star = (await cells.cell(i, j, k))[0]
  if (star) stars.push(star)
}
cells.dispose()
if (enabled) for (const star of stars.slice(1, 16)) visited.add(star.id)
update()
const fixture = {
  stars,
  state,
  repeat: () => atlas?.update(snapshot),
  actions,
  requests,
  finish: () => pending?.(),
  reject,
  repeatQuote: () => atlas?.update({ ...snapshot }),
  deferred: () => pending,
  quote,
  update,
  stats: () => atlas?.stats(),
  refresh: () => atlas?.refresh(),
}
export type Fixture = typeof fixture
Object.assign(window, { fixture })
