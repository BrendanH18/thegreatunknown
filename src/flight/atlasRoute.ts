import type {
  Atlas,
  AtlasBrowse,
  AtlasQuery,
  Dispatch,
  Flight,
  JobPool,
  Journal,
  JumpQuote,
  Random,
  Star,
} from '../core/contracts'
import { quoteJump } from '../game'
import { createAtlas } from '../ui'
import type { survey } from './atlasRouteStars'

type Survey = Awaited<ReturnType<typeof survey>>
type Chart = ReturnType<Survey['open']>
const local = { kind: 'local' } as const

export function createAtlasRoute(
  root: HTMLElement,
  dispatch: Dispatch,
  current: Star,
  journal: Journal,
  random: Random,
  jobs: JobPool,
  preview: () => Flight,
  restriction: () => string | null,
) {
  let atlas: Atlas | undefined
  let opening: AbortController | undefined
  let request: AbortController | undefined
  let snapshot: Survey | undefined
  let chart: Chart | undefined
  let visited: ReadonlySet<string> = new Set()
  let count = 0
  let submitted = ''
  let selected = ''
  let quote: JumpQuote | null = null
  let revision = 0

  function blocked(message: string): JumpQuote {
    return {
      blocked: message,
      availableKg: preview().ship.fuel,
      fuelKg: 0,
      cooldownSeconds: journal.cooldown,
      afterJumpSeconds: 0,
    }
  }

  function supersede() {
    request?.abort()
    request = undefined
    submitted = selected = ''
    quote = null
  }

  function lookup(id: string) {
    if (selected === id) return quote
    supersede()
    if (!chart) return null
    selected = id
    const { signal } = (request = new AbortController())
    // Always resolve the selected ID, even when a previous sample included
    // a Star. Only the current, paused flight can supply a usable quote.
    void chart.select(id, AbortSignal.any([signal, AbortSignal.timeout(30000)])).then(
      (destination) => {
        if (signal.aborted) return
        if (destination?.star.id !== id || !destination.available)
          quote = blocked('System unavailable · observation only')
        else {
          const value = quoteJump(destination.star, journal, preview())
          quote = { ...value, blocked: value.blocked ?? restriction() }
        }
        atlas?.refresh()
      },
      () => {
        if (signal.aborted) return
        quote = blocked('Lookup failed · close and reopen the atlas to retry')
        atlas?.refresh()
      },
    )
    return null
  }

  function publish(description: string, stars: readonly Star[] | null, browse?: AtlasBrowse) {
    count = stars?.length ?? 0
    atlas?.update({
      revision: ++revision,
      current,
      visited,
      ...(browse && { browse }),
      stars,
      description,
      quote: lookup,
    })
  }

  function open(result: Survey) {
    visited = new Set(journal.visited)
    const active = (chart = result.open(current.id, journal.visited))
    function browse(query: AtlasQuery) {
      if (chart !== active || !atlas || submitted) return
      supersede()
      const state = { query, request: browse, busy: false, pages: 1 }
      if (query.kind === 'local') {
        publish(result.description, result.stars, state)
        return
      }
      const { signal } = (request = new AbortController())
      publish('', null, { ...state, busy: true })
      void sample(active, query, AbortSignal.any([signal, AbortSignal.timeout(30000)])).then(
        (rows) => {
          if (signal.aborted || chart !== active) return
          publish(rows.description, rows.stars, {
            ...state,
            pages: rows.pages,
            ...(rows.focusId && { focusId: rows.focusId }),
          })
        },
        () => {
          if (!signal.aborted && chart === active)
            publish('Sample unavailable · Browse stars to retry', [], state)
        },
      )
    }
    browse(local)
  }

  async function load(signal: AbortSignal) {
    try {
      const { survey } = await import('./atlasRouteStars')
      const result = await survey(journal, random, jobs, signal)
      if (signal.aborted) {
        result.voyage.dispose()
        return
      }
      snapshot = result
      opening = undefined
      open(result)
    } catch {
      if (!signal.aborted) publish('Catalogue unavailable · close and reopen to retry', [])
    }
  }

  function close() {
    opening?.abort()
    opening = undefined
    supersede()
    chart?.dispose()
    chart = undefined
    visited = new Set()
    count = 0
    atlas?.dispose()
    atlas = undefined
  }

  return {
    visible(show: boolean) {
      if (show === !!atlas) return
      if (!show) return close()
      // The quote is for display. Only a confirmation emitted by the
      // current panel can start the independent journey transaction.
      const panel: Atlas = createAtlas(root, (action) => {
        if (panel !== atlas) return
        if (action.type !== 'jump') return dispatch(action)
        if (submitted || action.star.id !== selected || quote?.blocked !== null) return
        submitted = selected
        try {
          dispatch(action)
        } catch (error) {
          submitted = ''
          throw error
        }
      })
      atlas = panel
      if (snapshot) return open(snapshot)
      opening = new AbortController()
      publish('Local stars and nearby regions', null)
      void load(opening.signal)
    },
    confirmed(id: string) {
      return (
        !!atlas && !!submitted && submitted === id && selected === id && quote?.blocked === null
      )
    },
    stats: () => ({
      ...snapshot?.voyage.stats(),
      ...atlas?.stats(),
      open: !!atlas,
      count,
      revision,
    }),
    dispose() {
      close()
      snapshot?.voyage.dispose()
      snapshot = undefined
    },
  }
}

async function sample(
  chart: Chart,
  query: AtlasQuery,
  signal: AbortSignal,
): Promise<{
  stars: readonly Star[]
  pages: number
  description: string
  focusId?: string
}> {
  if (query.kind === 'exact') {
    const destination = await chart.select(query.id, signal)
    if (destination?.star.id !== query.id)
      return { stars: [], pages: 1, description: 'Unknown star in this universe' }
    return {
      stars: [destination.star],
      pages: 1,
      description: destination.available ? 'Verified star' : 'Observation only',
      focusId: query.id,
    }
  }
  if (query.kind === 'local') throw new RangeError('Local sample already loaded')
  const page = await chart.page(
    query.kind === 'cell'
      ? query
      : !('page' in query)
        ? { kind: 'regions' }
        : { kind: query.kind === 'nearby' ? 'catalogue' : 'visits', page: query.page },
    signal,
  )
  const counts = page.stars.length + (page.stars.length === 1 ? ' star' : ' stars')
  const description =
    query.kind === 'regions'
      ? counts + ' · ' + page.coverage.filter((cell) => cell.count > 0).length + ' sampled regions'
      : query.kind === 'cell'
        ? counts + ' · ' + page.coverage.length + ' sampled cells'
        : query.kind === 'visits'
          ? counts + ' · verified visits'
          : counts + ' · local catalogue'
  return { stars: page.stars, pages: page.pages, description }
}
