import type { Atlas, AtlasQuery, AtlasSample, Dispatch, JumpQuote } from '../core/contracts'
import { browseStars } from './atlas/browse'
import { horizon } from './glass'
import { navigate } from './systemInput'
import { AtlasView, centre, course, limit, marker, name, range, type Mark } from './atlas/geometry'
import { plot } from './atlas/plot'
import { profile } from './atlas/profile'
import { matchedAlias, searchStars } from './atlas/search'
import { preview, properties, validStar } from './atlas/travel'
import './system.css'
import './atlas.css'

const markup = `
<header><h2>${horizon}Galaxy atlas</h2><button>Return to flight</button></header>
<section>
  <div class="epoch"><span></span><span>Galactic plane</span></div>
  <canvas tabindex="0" aria-label="Star map. Arrows pan, plus and minus zoom. Search to select by name or ID."></canvas>
  <small role="status">Loading catalogue…</small>
  <nav aria-label="Map view">
    <button title="View the whole galaxy">Galaxy</button><button title="Centre on your ship">Local</button><button>Sol</button>
    <button class="regions" aria-label="Explore regions" title="Load stars across the galaxy" hidden><span>Explore </span>Regions</button>
    <button aria-label="Zoom out">−</button><button aria-label="Zoom in">+</button>
  </nav>
</section>
<aside>
  <article>
    <div class="identity" aria-live="polite" aria-atomic="true"><small></small><strong></strong><button class="focus" disabled>Focus</button></div>
    <div class="route"></div><div class="bearing"></div><div class="type"></div>
    <div class="fuel"></div><div role="status" id="jump-status"></div>
    <div class="jumpReserve" id="jump-warning" aria-live="polite" aria-atomic="true"></div>
    <div class="actions">
      <button class="browse">Find a star</button>
      <button class="inspect" aria-haspopup="dialog" disabled>Star details</button>
      <button class="review" aria-describedby="jump-status jump-warning" disabled>Review jump</button>
    </div>
  </article>
  <div class="catalogue">
    <div class="actions"><input type="search" aria-label="Star name or ID" placeholder="Star name or ID" autocomplete="off"><button class="back">Back</button></div>
    <div class="availability" role="group" aria-label="Filter by travel" hidden>
      <button class="visitable" aria-pressed="true">Can visit</button>
      <button class="allStars" aria-pressed="false">All stars</button>
      <button aria-pressed="false">View only</button>
    </div>
    <div class="pages"><small role="status"></small><button aria-label="Previous results">‹</button><button aria-label="Next results">›</button></div>
    <div class="results" role="group" aria-label="Choose a star"></div>
  </div>
</aside>
<dialog aria-label="Confirm jump">
  <small>Jump request</small><h3></h3><p></p>
  <div class="jumpReserve" id="jump-risk"></div>
  <div class="actions"><button autofocus>Cancel</button><button class="confirm" aria-describedby="jump-risk">Confirm jump</button></div>
</dialog>`

// Only navigation preferences survive a hidden tab. The returning pilot
// gets a new sample, a new inspection and a fresh, unconfirmed quote.
interface AtlasPosition {
  query: AtlasQuery
  selection: string
  filter: string
  page: number
  scope: 'all' | 'visitable' | 'observe'
  profile: boolean
  searching: boolean
}
type AtlasPanel = Atlas & { readonly closed?: boolean; position?(): AtlasPosition | undefined }

export const createAtlas = (
  root: HTMLElement,
  dispatch: Dispatch,
  restored?: AtlasPosition,
): AtlasPanel => {
  const dialog = document.createElement('dialog')
  dialog.className = 'tgu-system tgu-atlas'
  dialog.ariaLabel = 'Galaxy atlas'
  dialog.innerHTML = markup
  root.append(dialog)
  const find = (selector: string) => dialog.querySelector<HTMLElement>(selector)!
  const button = (selector: string) => dialog.querySelector<HTMLButtonElement>(selector)!
  const canvas = dialog.querySelector('canvas')!
  const search = dialog.querySelector('input')!
  const confirm = dialog.querySelector('dialog')!
  const results = find('.results')
  const review = button('.review')
  const inspect = button('.inspect')
  const regions = button('.regions')
  const profileView = profile(dialog)
  const status = find('article [role=status]')
  const fuel = find('.fuel')
  const warning = find('#jump-warning')
  const risk = find('#jump-risk')
  const focus = button('.focus')
  const previous = button('.pages button')
  const next = button('.pages button:last-child')
  const nav = dialog.querySelectorAll<HTMLButtonElement>('nav button:not(.regions)')
  const view = new AtlasView()
  let sample: AtlasSample | undefined
  let selection = ''
  let catalogueState = 'Loading catalogue…'
  let points: Mark[] = []
  let filtered = searchStars([], '', inScope)
  let here: Mark | undefined, selected: Mark | undefined
  let preset: Mark | 'galaxy' | 'sample' | 'route' | undefined
  let page = 0,
    frame = 0,
    disposed = false
  let pending: string | undefined
  let picker: ReturnType<typeof browseStars> | undefined
  let waiting: AtlasQuery | undefined
  let includesOrigin = false
  let hasSol = false
  const catalogue = find('.catalogue')
  const availability = find('.availability')
  const visitable = button('.visitable')
  const all = button('.allStars')
  let scope = visitable
  const browse = button('.browse')
  let approved: JumpQuote | undefined
  const size = 8
  const chart = plot(canvas, view, schedule)

  function schedule() {
    if (!frame && !disposed)
      frame = requestAnimationFrame(() => {
        frame = 0
        view.width = canvas.clientWidth
        view.height = canvas.clientHeight
        if (!here || !view.width || !view.height) return
        if (preset === 'sample') view.fit(points, includesOrigin ? undefined : here)
        else if (preset === 'route') view.fit(selected ? [here, selected] : [here])
        else if (preset) {
          const galaxy = preset === 'galaxy'
          view.x = preset === 'galaxy' ? centre : preset.u
          view.y = preset === 'galaxy' ? 0 : preset.v
          view.scale = Math.min(view.width, view.height) / (galaxy ? 112000 : 30)
        }
        nav[0]!.ariaPressed = String(preset === 'galaxy')
        nav[1]!.ariaPressed = String(preset === here)
        chart.draw(points, here, selected, !!picker, sample?.seed)
      })
  }
  const observer = new ResizeObserver(schedule)
  observer.observe(canvas)
  function show(value?: typeof preset) {
    preset = value
    schedule()
  }
  function cancel() {
    approved = undefined
    if (confirm.open) confirm.close()
  }
  function loading() {
    return sample?.stars === null || !!waiting || !!sample?.browse?.busy
  }
  function controls() {
    // A cold atlas opens before its first list arrives. A filter submitted
    // during that gap has no result for Enter to select.
    catalogue.inert = search.disabled = browse.disabled = !!pending || loading()
    regions.hidden = !sample?.browse
    regions.disabled = catalogue.inert
    nav[2]!.disabled = !hasSol || catalogue.inert
    if (sample?.browse) {
      picker ??= browseStars(dialog, request)
      const note = waiting
        ? 'Requesting sample…'
        : [catalogueState, sample.description].filter(Boolean).join(' · ')
      picker.display(sample.browse, note, !!pending, waiting)
    }
  }
  function request(query: AtlasQuery) {
    if (disposed || !sample?.browse || pending || confirm.open) return
    profileView.close()
    waiting = query
    dialog.classList.remove('searching')
    find('aside').scrollTop = 0
    search.value = ''
    page = 0
    if (document.activeElement === regions) canvas.focus()
    else picker?.open.focus()
    controls()
    refresh()
    try {
      sample.browse.request(query)
    } catch {
      if (disposed || waiting !== query) return
      waiting = undefined
      controls()
      filter()
      refresh()
      find('.sampleBar span').textContent = 'Request failed · Browse stars to retry'
    }
  }
  function refresh() {
    if (!sample || disposed) return null
    // quote(id) can change the root's active destination. Keep probing the
    // submitted ID even if a replacement page no longer contains its row.
    const destination = pending ?? (!loading() && selected !== here ? selected?.star.id : undefined)
    const route = destination ? preview(sample, destination) : undefined
    const q = route?.quote
    // A list refresh alone says nothing about an outstanding transaction.
    // The root can report rejection by blocking the requested destination.
    if (pending && q && q.blocked !== null) {
      pending = undefined
      controls()
    }
    inspect.disabled = !sample.inspect || !selected || !!pending || loading()
    const message = pending
      ? 'Jump requested · ' + pending
      : loading()
        ? 'Loading sample…'
        : (route?.message ?? (selected ? 'Current system' : 'Selection unavailable'))
    const text = route?.fuel ?? ''
    const changed =
      approved &&
      (message ||
        !q ||
        q.freeService !== approved.freeService ||
        q.fuelKg !== approved.fuelKg ||
        q.availableKg !== approved.availableKg ||
        q.afterJumpSeconds !== approved.afterJumpSeconds)
    if (changed) {
      cancel()
      canvas.focus()
    }
    if (fuel.textContent !== text) fuel.textContent = text
    const caution = message ? '' : (route?.warning ?? '')
    if (warning.textContent !== caution) warning.textContent = caution
    const feedback =
      message ||
      (changed
        ? 'Quote changed · Review again'
        : (q?.preparation ?? (caution ? '' : 'Eligible for jump')))
    if (status.textContent !== feedback) status.textContent = feedback
    if (review.disabled !== !!message) {
      const recover = document.activeElement === review
      review.disabled = !!message
      if (recover) canvas.focus()
    }
    return message ? null : q
  }
  function identity(m: Mark) {
    const paired = sample?.browse?.query.kind === 'binaries' && (m !== here || includesOrigin)
    const location =
      m === here ? 'Here' : !m.canVisit ? 'View only' : m.visited ? 'Visited' : 'Unvisited'
    return m.star.id + (paired ? ' · Binary' : '') + ' · ' + location
  }
  function details() {
    const m = selected
    focus.disabled = !m
    find('.epoch span:last-child').textContent =
      picker && m && m !== here ? 'To ' + name(m.star) : 'Galactic plane'
    find('.identity small').textContent = m ? identity(m) : selection
    find('.identity strong').textContent = m ? name(m.star) : 'Choose a star'
    find('.route').textContent = m && here ? range(m.distance) + ' from ' + name(here.star) : ''
    find('.bearing').textContent = m && here && m !== here ? course(here, m) : ''
    find('.type').textContent = m ? properties(m.star) : ''
    refresh()
  }
  function choose(m: Mark, centreOnStar = false) {
    if (
      disposed ||
      pending ||
      loading() ||
      confirm.open ||
      picker?.modal.open ||
      !points.includes(m)
    )
      return
    profileView.close()
    selection = m.star.id
    selected = m
    dialog.classList.remove('searching')
    find('aside').scrollTop = 0
    details()
    for (const row of results.children)
      row.ariaPressed = String((row as HTMLElement).dataset.id === m.star.id)
    show(centreOnStar || !m.visible ? m : preset)
    canvas.focus()
  }
  function list() {
    results.replaceChildren()
    const { matches, term, action } = filtered
    const start = page * size
    for (const m of matches.slice(start, start + size)) {
      const row = document.createElement('button')
      const star = document.createElement('span'),
        distance = document.createElement('span')
      const group = sample?.browse?.query.kind === 'regions' && m.region
      star.textContent = group ? group + ' · ' + name(m.star) : name(m.star)
      const alias = matchedAlias(m.star.id, term)
      if (alias) {
        const alternate = document.createElement('small')
        alternate.textContent = alias.label
        star.append(alternate)
      }
      star.style.setProperty('--body', m.tint)
      const id = document.createElement('small')
      id.textContent = sample?.canVisit && (m === here || !m.canVisit) ? m.star.id : identity(m)
      star.append(id)
      distance.textContent = range(m.distance)
      if (sample?.canVisit) {
        const badge = document.createElement('b')
        badge.textContent = m === here ? 'Here' : m.canVisit ? 'Jump' : 'View only'
        if (m !== here && m.canVisit) badge.className = 'jump'
        distance.append(badge)
      }
      row.dataset.id = m.star.id
      row.ariaPressed = String(m === selected)
      row.append(star, distance)
      row.onclick = () => {
        if (results.contains(row)) choose(m)
      }
      results.append(row)
    }
    results.scrollTop = 0
    previous.disabled = !page
    next.disabled = start + size >= matches.length
    const status = find('.pages small')
    const count = `${start + 1}–${start + results.childElementCount} of ${matches.length}`
    if (action === 'reveal') status.textContent = 'Exact match hidden · Try All stars'
    else if (action === 'ambiguous') status.textContent = 'Multiple exact matches · Choose a star'
    else if (action === 'prefix') status.textContent = 'Longer IDs · Choose a star'
    else if (action === 'unlisted' && picker)
      status.textContent = 'ID not in list · Try Browse stars'
    else if (!matches.length)
      status.textContent =
        catalogueState ||
        (availability.hidden || scope === all ? 'No matches' : 'No matches · Try All stars')
    else {
      const exactFirst = action === 'exact' && !page && matches.length > 1
      status.textContent = count + (exactFirst ? ' · Exact match first' : ' · 3D range')
      return
    }
    if (matches.length > size) status.append(' · ' + count)
  }
  function inScope(m: Mark) {
    if (availability.hidden || scope === all) return true
    return m !== here && (scope === visitable ? m.canVisit : !m.canVisit)
  }
  function filter(keepPage = false) {
    filtered = catalogueState
      ? searchStars([], '', inScope)
      : searchStars(points, search.value, inScope, includesOrigin ? undefined : here)
    const { matches } = filtered
    page = keepPage ? Math.max(0, Math.min(page, Math.ceil(matches.length / size) - 1)) : 0
    list()
  }
  function setScope(choice: HTMLButtonElement) {
    scope = choice
    for (const item of availability.querySelectorAll('button'))
      item.ariaPressed = String(item === choice)
  }
  for (const item of availability.querySelectorAll('button'))
    item.onclick = () => {
      setScope(item)
      filter()
    }
  previous.onclick = () => {
    page--
    list()
    next.focus()
  }
  next.onclick = () => {
    page++
    list()
    previous.focus()
  }
  search.oninput = () => filter()
  results.onkeydown = (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey) return
    const row = e.target as HTMLElement
    if (e.key === 'ArrowDown') {
      if (row.nextElementSibling instanceof HTMLElement) row.nextElementSibling.focus()
      else if (!next.disabled) {
        page++
        list()
        button('.results button').focus()
      }
    } else if (e.key === 'ArrowUp') {
      if (row.previousElementSibling instanceof HTMLElement) row.previousElementSibling.focus()
      else if (page) {
        page--
        list()
        button('.results button:last-child').focus()
      } else search.focus()
    } else return
    e.preventDefault()
  }
  search.onkeydown = (e) => {
    if (e.isComposing) return
    const first = results.querySelector('button')
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      first?.focus()
    }
    if (e.key === 'Enter' && !e.repeat) {
      e.preventDefault()
      if (filtered.action === 'reveal') all.focus()
      else if (filtered.action === 'unlisted') (picker?.open ?? first)?.focus()
      else if (filtered.action === 'ambiguous' || filtered.action === 'prefix') first?.focus()
      else if (filtered.action === 'exact') {
        if (page) {
          page = 0
          list()
        }
        choose(filtered.matches[0]!)
      } else first?.click()
    }
  }
  browse.onclick = () => {
    dialog.classList.add('searching')
    search.focus()
  }
  button('.back').onclick = () => {
    dialog.classList.remove('searching')
    button('.browse').focus()
  }
  regions.onclick = () => request({ kind: 'regions' })
  inspect.onclick = () => {
    if (
      disposed ||
      !sample?.inspect ||
      !selected ||
      pending ||
      loading() ||
      confirm.open ||
      picker?.modal.open
    )
      return
    // Touch and Safari clicks need an explicit return target for the child dialog.
    inspect.focus({ preventScroll: true })
    profileView.open(sample, selected.star.id)
  }
  focus.onclick = () => {
    show(selected)
    canvas.focus()
  }
  nav[0]!.onclick = () => show('galaxy')
  nav[1]!.onclick = () => show(here)
  nav[1]!.disabled = nav[2]!.disabled = true
  nav[2]!.onclick = () => {
    const sol = points.find((m) => m.star.id === 'sun')
    if (sol) choose(sol, true)
  }
  for (const i of [3, 4])
    nav[i]!.onclick = () => {
      view.zoom(i === 3 ? 0.5 : 2)
      show()
    }
  navigate(
    canvas,
    view,
    () => show(),
    (x, y) => {
      const m = chart.hit(points, x, y, selected)
      if (m) choose(m)
    },
  )

  review.onclick = () => {
    let quote = refresh()
    if (!selected || !quote || disposed || confirm.open) return
    if (quote.preparation) {
      sample?.prepareJump?.(selected.star.id)
      quote = refresh()
      if (!quote || quote.preparation) return
    }
    profileView.close()
    approved = { ...quote }
    find('dialog h3').textContent = 'Jump to ' + name(selected.star) + '?'
    find('dialog p').textContent =
      selected.star.id + ' · ' + range(selected.distance) + '\n' + fuel.textContent
    confirm.ariaLabel = find('dialog h3').textContent
    risk.textContent = warning.textContent
    button('.confirm').textContent = risk.textContent ? 'Jump anyway' : 'Confirm jump'
    confirm.ariaDescription = [find('dialog p').textContent, risk.textContent]
      .filter(Boolean)
      .join('\n')
    confirm.showModal()
    button('dialog button[autofocus]').focus()
  }
  button('dialog button[autofocus]').onclick = cancel
  confirm.oncancel = (e) => {
    e.preventDefault()
    cancel()
  }
  button('.confirm').onclick = () => {
    if (disposed || !selected || !confirm.open || !refresh() || !approved) return
    cancel()
    pending = selected.star.id
    controls()
    inspect.disabled = true
    review.disabled = true
    warning.textContent = ''
    status.textContent = 'Jump requested · ' + pending
    canvas.focus()
    const { id, name, position, spectralClass, absoluteMagnitude, mass, temperature } =
      selected.star
    try {
      dispatch({
        type: 'jump',
        star: {
          id,
          name,
          position: { x: position.x, y: position.y, z: position.z },
          spectralClass,
          absoluteMagnitude,
          mass,
          temperature,
        },
      })
    } catch {
      pending = undefined
      controls()
      refresh()
      status.textContent = 'Jump request failed · Review again'
    }
  }
  const close = () => dispatch({ type: 'panel', panel: 'flight' })
  button('header button').onclick = close
  dialog.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  dialog.onkeydown = (e) => {
    if (e.repeat && (e.key === 'Enter' || e.key === 'Escape')) e.preventDefault()
  }
  dialog.showModal()
  canvas.focus()
  return {
    get closed() {
      return !dialog.open || !dialog.isConnected
    },
    position() {
      if (disposed || !sample?.browse || loading() || pending || !selected || !sample.stars?.length)
        return
      return {
        query: sample.browse.query,
        selection: selected.star.id,
        filter: search.value,
        page,
        scope: scope === all ? 'all' : scope === visitable ? 'visitable' : 'observe',
        profile: profileView.showing(),
        searching: dialog.classList.contains('searching'),
      }
    },
    update(value) {
      if (
        disposed ||
        sample === value ||
        !Number.isSafeInteger(value.revision) ||
        value.revision < 0 ||
        (sample && value.revision < sample.revision)
      )
        return

      // The list and origin are stable within a revision. Quote completion
      // may replace just the sample, or arrive through refresh().
      if (sample && sample.revision === value.revision) {
        if (value.current?.id !== sample.current?.id) return
        if (sample.inspect && !value.inspect) profileView.close()
        if (sample.seed !== value.seed) schedule()
        if (sample.visited === value.visited && sample.description === value.description) {
          sample = value
          refresh()
          return
        }
      }
      if (sample?.revision !== value.revision) profileView.close()
      const stars = value.browse?.busy ? null : value.stars
      const index = new Map<string, Mark>()
      const currentValid = validStar(value.current)
      let invalid = !currentValid || (!!stars && stars.length > limit)
      if (stars && !invalid)
        for (const star of stars) {
          if (!validStar(star) || index.has(star.id)) {
            invalid = true
            break
          }
          index.set(star.id, marker(star, value.current, value.visited, value.canVisit?.(star)))
        }
      if (index.size === limit && !index.has(value.current.id)) invalid = true
      if (invalid) index.clear()
      const reset = !here || here.star.id !== value.current?.id
      const confirming = confirm.open
      const active = document.activeElement
      const browsing =
        active instanceof HTMLElement && results.contains(active) ? active.dataset.id : undefined
      cancel()
      const requested = !!waiting || !!sample?.browse?.busy || (reset && !!value.browse)
      const focusId = sample?.revision === value.revision ? undefined : value.browse?.focusId
      waiting = undefined
      sample = value
      if (!value.browse && picker) {
        picker.dispose()
        picker = undefined
      }
      search.ariaLabel = search.placeholder = value.browse ? 'Filter this list' : 'Star name or ID'
      browse.textContent = value.browse ? 'Filter list' : 'Find a star'
      includesOrigin = !value.browse || index.has(value.current?.id)
      // Only returned rows qualify for focus. The origin is always plotted.
      const focusReturned = !pending && focusId && index.has(focusId)
      here = currentValid ? marker(value.current, value.current, value.visited) : undefined
      if (here) index.set(here.star.id, here)
      else canvas.width = 0
      const position = stars && restored?.query === value.browse?.query ? restored : undefined
      if (stars) restored = undefined
      const returning = position && index.get(position.selection)
      const target = returning ?? (focusReturned ? index.get(focusId) : undefined)
      availability.hidden = !value.canVisit
      if (target && !inScope(target)) setScope(all)
      if (!pending && (reset || requested || target || value.browse?.busy)) {
        selection = here?.star.id ?? ''
        search.value = ''
        page = 0
      }
      if (target) selection = target.star.id
      if (position && returning) {
        search.value = position.filter
        page = position.page
        setScope(
          position.scope === 'all'
            ? all
            : position.scope === 'visitable'
              ? visitable
              : button('.availability button:last-child'),
        )
      }
      selected = index.get(selection)
      points = [...index.values()]
      // Retain the route's order and first selection for curated primary lists.
      const kind = value.browse?.query.kind
      if (kind !== 'binaries' && kind !== 'surveys') points.sort((a, b) => a.distance - b.distance)
      nav[1]!.disabled = !here
      hasSol = index.has('sun')
      find('.epoch span').textContent = here ? 'From ' + name(here.star) : 'Position unavailable'
      catalogueState = invalid
        ? 'Invalid star sample'
        : !stars
          ? value.browse?.busy
            ? 'Loading…'
            : 'Loading catalogue…'
          : !stars.length
            ? 'No matches'
            : ''
      controls()
      if (!picker)
        find('section small').textContent = [catalogueState, value.description]
          .filter(Boolean)
          .join(' · ')
      details()
      filter(true)
      if (target) show(target === here ? here : 'route')
      else if (requested && kind === 'regions') show('galaxy')
      else if (requested && stars?.length && value.browse && 'page' in value.browse.query)
        show('sample')
      else
        show(
          reset || requested
            ? here
            : typeof preset === 'string'
              ? preset
              : index.get(preset?.star.id ?? ''),
        )
      if (returning && position?.profile && value.inspect) inspect.click()
      else if (returning && position?.searching) browse.click()
      else if (browsing) {
        const row = Array.from(results.querySelectorAll('button')).find(
          (r) => r.dataset.id === browsing,
        )
        if (row) row.focus()
        else search.focus()
      } else if (
        confirming ||
        (target && !picker?.modal.open) ||
        !dialog.contains(document.activeElement)
      )
        canvas.focus()
    },
    refresh,
    stats: () => ({
      ...chart.stats,
      revision: sample?.revision ?? -1,
      selection,
      pending: !!pending,
      records: points.length,
      scale: view.scale,
      x: view.x,
      y: view.y,
    }),
    dispose() {
      if (disposed) return
      disposed = true
      here = selected = preset = undefined
      sample = undefined
      points.length = filtered.matches.length = 0
      results.replaceChildren()
      observer.disconnect()
      cancelAnimationFrame(frame)
      profileView.dispose()
      chart.dispose()
      cancel()
      picker?.dispose()
      dialog.close()
      dialog.remove()
      document.querySelector<HTMLCanvasElement>('#space')?.focus({ preventScroll: true })
    },
  }
}
