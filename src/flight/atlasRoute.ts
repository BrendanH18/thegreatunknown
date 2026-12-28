import type {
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
import { warpRates } from './ticks'

type Survey = Awaited<ReturnType<typeof survey>>
type Chart = ReturnType<Survey['open']>
type Panel = ReturnType<typeof createAtlas>
const local = { kind: 'local' } as const

export function createAtlasRoute(
  root: HTMLElement,
  dispatch: Dispatch,
  current: Star,
  journal: Journal,
  random: Random,
  jobs: JobPool,
  preview: () => Flight & { readonly autopilotCap?: number },
  restriction: (time: number) => string | null,
  prepareJump?: () => void,
) {
  let atlas: Panel | undefined
  let opening: AbortController | undefined
  let request: AbortController | undefined
  let inspection: AbortController | undefined
  let resumeInspection: (() => void) | undefined
  let snapshot: Survey | undefined
  let chart: Chart | undefined
  let visited: ReadonlySet<string> = new Set()
  let count = 0
  let submitted = ''
  let selected = ''
  let epoch = 0
  let quotedStar: Star | undefined
  let quote: JumpQuote | null = null
  let revision = 0
  let nextQuery: AtlasQuery = local
  let position: Parameters<typeof createAtlas>[2]

  function isOpen() {
    return !!atlas && !atlas.closed
  }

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
    inspection?.abort()
    request?.abort()
    request = undefined
    submitted = selected = ''
    quotedStar = undefined
    quote = null
  }

  function fare(star: Star, allowPreparation = false): JumpQuote {
    const flight = preview()
    // Model just the clock change for the preview. Confirmation and departure
    // must always pass the strict checks on the actual flight.
    // A program can be at 1× for a planning or encounter tick and speed up again.
    const canAccelerate = (flight.autopilotCap ?? 1) > 1
    const prep =
      allowPreparation &&
      prepareJump &&
      (flight.warp > 1 || flight.paused || canAccelerate) &&
      warpRates.some((rate) => rate === flight.warp)
    const value = quoteJump(
      star,
      journal,
      prep ? { ...flight, paused: false, warp: 1, rails: false } : flight,
    )
    const blocked =
      flight.time === epoch && (!canAccelerate || prep)
        ? (value.blocked ?? restriction(flight.time))
        : 'Flight changed · Reopen the atlas to review'
    return Object.freeze({
      ...value,
      blocked,
      freeService: journal.mode === 'sandbox',
      ...(prep &&
        !blocked && {
          preparation: flight.paused
            ? 'Review resumes flight at 1×'
            : canAccelerate
              ? 'Review limits Autopilot to 1×'
              : 'Review sets time warp to 1×',
        }),
    })
  }

  // Recheck at submission and departure, never during map animation.
  // The journey still resolves the ID independently and owns the debit.
  function unchanged(id: string) {
    if (quotedStar?.id !== id || quote?.blocked !== null || quote.preparation) return false
    const fresh = fare(quotedStar)
    if (
      fresh.blocked === null &&
      fresh.availableKg === quote.availableKg &&
      fresh.fuelKg === quote.fuelKg &&
      fresh.cooldownSeconds === quote.cooldownSeconds &&
      fresh.afterJumpSeconds === quote.afterJumpSeconds
    )
      return true
    submitted = ''
    quote = { ...fresh, blocked: 'Flight changed · Reopen the atlas to review' }
    atlas?.refresh()
    return false
  }

  async function readProfile(active: Chart, id: string, caller: AbortSignal) {
    caller.throwIfAborted()
    inspection?.abort()
    const owner = (inspection = new AbortController())
    const signal = AbortSignal.any([caller, owner.signal, AbortSignal.timeout(30000)])
    try {
      // A chart read supersedes its predecessor, so never start details
      // over an unresolved fare. Keep only the latest waiting reader.
      if (selected && !quote) {
        await new Promise<void>((resolve) => {
          function resume() {
            signal.removeEventListener('abort', resume)
            resumeInspection = undefined
            resolve()
          }
          resumeInspection = resume
          signal.addEventListener('abort', resume, { once: true })
        })
      }
      signal.throwIfAborted()
      const result = await active.inspect(id, signal)
      signal.throwIfAborted()
      return result
    } finally {
      if (inspection === owner) inspection = undefined
    }
  }

  function lookup(id: string) {
    if (selected === id) return quote
    if (submitted) return null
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
          quote = blocked('This star is for observation only')
        else {
          quotedStar = destination.star
          quote = fare(quotedStar, true)
        }
        resumeInspection?.()
        atlas?.refresh()
      },
      () => {
        if (signal.aborted) return
        quote = blocked('Lookup failed · close and reopen the atlas to retry')
        resumeInspection?.()
        atlas?.refresh()
      },
    )
    return null
  }

  function publish(description: string, stars: readonly Star[] | null, browse?: AtlasBrowse) {
    count = stars?.length ?? 0
    const active = chart
    const generation = ++revision
    const live = () => chart === active && revision === generation && isOpen()
    atlas?.update({
      revision: generation,
      seed: journal.seed,
      time: epoch,
      current,
      visited,
      ...(active &&
        snapshot &&
        stars && {
          canVisit: snapshot.voyage.canVisit,
          prepareJump(id: string) {
            if (!live() || submitted || !quote?.preparation || quotedStar?.id !== id) return
            const fresh = fare(quotedStar, true)
            if (!fresh.preparation) {
              quote = fresh
              return
            }
            prepareJump?.()
            quote = fare(quotedStar)
          },
          inspect(id: string, signal: AbortSignal) {
            if (!live() || submitted)
              return Promise.reject(new DOMException('Atlas changed', 'AbortError'))
            return readProfile(active, id, signal)
          },
        }),
      ...(browse && { browse: { ...browse, request: (query) => live() && browse.request(query) } }),
      stars,
      description,
      quote: (id) => (active && stars && live() ? lookup(id) : null),
    })
  }

  function open(result: Survey, initial: AtlasQuery) {
    const active = (chart = result.open(current.id, journal.visited))
    visited = new Set(active.visits())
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
      void sample(active, query, epoch, AbortSignal.any([signal, AbortSignal.timeout(30000)])).then(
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
    browse(initial)
  }

  async function load(signal: AbortSignal, initial: AtlasQuery) {
    try {
      const { survey } = await import('./atlasRouteStars')
      const result = await survey(journal, random, jobs, signal)
      if (signal.aborted) {
        result.voyage.dispose()
        return
      }
      snapshot = result
      opening = undefined
      open(result, initial)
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
    focusSystem(id: string) {
      position = undefined
      nextQuery = { kind: 'exact', id }
    },
    suspend() {
      if (!atlas) return
      position = !atlas.closed && !submitted ? atlas.position?.() : undefined
      close()
    },
    visible(show: boolean) {
      // The browser can dismiss a dialog between two galaxy frames. Never
      // reuse its chart, selection or pending fare on an immediate reopen.
      if (show && atlas?.closed) close()
      if (show === !!atlas) return
      if (!show) return close()
      // Consume before loading. A cancelled opening must not redirect a
      // later visit, and a search never counts as jump confirmation.
      const restore = position
      position = undefined
      const initial = restore?.query ?? nextQuery
      nextQuery = local
      // The quote is for display. Only a confirmation emitted by the
      // current panel can start the independent journey transaction.
      const panel: Panel = createAtlas(
        root,
        (action) => {
          if (panel !== atlas) return
          // Release modal focus now so a flight shortcut before the next
          // frame reaches the canvas, even when native dismissal was prevented.
          if (action.type === 'panel' && action.panel === 'flight') close()
          if (action.type !== 'jump') return dispatch(action)
          if (panel.closed || submitted || action.star.id !== selected || !unchanged(selected))
            return
          inspection?.abort()
          submitted = selected
          try {
            dispatch(action)
          } catch (error) {
            submitted = ''
            throw error
          }
        },
        restore,
      )
      atlas = panel
      epoch = preview().time
      if (snapshot) return open(snapshot, initial)
      opening = new AbortController()
      publish(
        initial.kind === 'exact' ? 'Locating system…' : 'Local stars and nearby regions',
        null,
      )
      void load(opening.signal, initial)
    },
    confirmed(id: string) {
      return isOpen() && !!submitted && submitted === id && selected === id && unchanged(id)
    },
    stats: () => ({
      ...snapshot?.voyage.stats(),
      ...atlas?.stats(),
      open: isOpen(),
      count,
      revision,
    }),
    dispose() {
      position = undefined
      nextQuery = local
      close()
      snapshot?.voyage.dispose()
      snapshot = undefined
    },
  }
}

async function sample(
  chart: Chart,
  query: AtlasQuery,
  time: number,
  signal: AbortSignal,
): Promise<{
  stars: readonly Star[]
  pages: number
  description: string
  focusId?: string
}> {
  if (query.kind === 'binaries') return chart.binaries(signal)
  if (query.kind === 'surveys') return chart.surveys(time, signal)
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
