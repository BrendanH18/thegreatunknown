import type { Action, Dispatch } from '../core/contracts'
import { rankFor } from '../core/missions'
import { evidence, physical, type JournalSample } from './codex'
import { adaptAutopilotPath, attachScrollCue, followAutopilotPath } from './readings'
import { flightNames } from './saveDescription'
import { tabCycle } from './tabCycle'
import { upgrades } from './upgrades'
import styles from './journal.css?inline'
import plateStyles from './fieldPlate.css?inline'
import cueStyles from './scrollCue.css?inline'

const template = `
<header class="line">
  <svg aria-hidden="true" width="56" height="56" viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="1.6">
    <circle cx="28" cy="28" r="17"/>
    <ellipse cx="28" cy="28" rx="28" ry="8" transform="rotate(-35 28 28)"/>
    <circle cx="44" cy="12" r="3" fill="currentColor"/>
    <path d="M9 10h8m-4-4v8m28 31h6m-3-3v6"/>
  </svg>
  <div><small></small><h2>Flight journal</h2></div>
  <div class="funds"></div>
  <button autofocus>Return to flight</button>
</header>
<nav aria-label="Journal sections"><button></button><button></button><button>Upgrades</button></nav>
<div class="notice" role="status" tabindex="-1"></div>
<div class="browse">
  <aside>
    <input type="search" placeholder="Search alias or ID" aria-label="Search alias or ID" maxlength="256" autocomplete="off" spellcheck="false">
    <div class="results"></div>
    <footer class="line"><button aria-label="Previous page">‹</button><span role="status"></span><button aria-label="Next page">›</button></footer>
  </aside>
  <article aria-label="Record details" tabindex="0">
    <div class="identity">
      <button class="list">‹ Back to list</button>
      <div><small></small><h3></h3></div>
      <button class="rename">Rename</button>
    </div>
    <code></code>
    <div class="comparison"></div>
    <div class="facts"></div>
    <div class="lookup" role="status"></div>
    <button class="retry">Retry lookup</button>
    <div class="log"></div>
  </article>
</div>
<div class="store" role="region" aria-label="Ship upgrades" tabindex="0" hidden>
  <p>Each body pays once. Scan for data. Collect dust within the target’s range to earn 2 resources.<span class="fitted"></span></p>
  <p class="rank"></p>
  <div class="offers"></div>
</div>
<div class="scrollCue" aria-hidden="true" hidden>More ↓</div>
<dialog><h3></h3><p></p>
  <label>New alias<input maxlength="128" autocomplete="off" spellcheck="false"></label>
  <div class="hint" role="status"></div>
  <div class="line"><button>Cancel</button><button class="primary"></button></div>
</dialog>`
const pageSize = 8
type Request = Extract<Action, { type: 'rename' | 'upgrade' }>

export function createJournal(host: HTMLElement, dispatch: Dispatch) {
  const menu = document.createElement('dialog')
  menu.className = 'flight-journal'
  menu.ariaLabel = 'Flight journal'
  menu.innerHTML = template
  const style = document.createElement('style')
  style.textContent = styles + plateStyles + cueStyles
  menu.prepend(style)
  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    menu.querySelector<T>(selector)!
  const button = (selector: string) => find<HTMLButtonElement>(selector)
  const back = button('header button')
  const tabs = [...menu.querySelectorAll('nav button')]
  const notice = find('.notice')
  const search = find<HTMLInputElement>('aside input')
  const results = find('.results')
  const previous = button('footer button')
  const next = button('footer button:last-child')
  const status = find('footer span')
  const article = find('article')
  const rename = button('.rename')
  const retry = button('.retry')
  const lookup = find('.lookup')
  const plate = find('.comparison')
  const facts = find('.facts')
  const review = find<HTMLDialogElement>('dialog')
  const alias = find<HTMLInputElement>('label input')
  const cancel = review.querySelector('button')!
  const accept = review.querySelector<HTMLButtonElement>('.primary')!
  const narrow = matchMedia('(max-width: 700px)')
  const lifetime = new AbortController()
  const { signal } = lifetime
  followAutopilotPath(() => [review, review.querySelector('p')!], signal)
  const scrollCue = attachScrollCue(find('.store'), find('.scrollCue'), signal, [find('.offers')])
  let sample: JournalSample | undefined
  let pending: { action: Request; source: HTMLButtonElement } | undefined
  let reading: AbortController | undefined
  let selected = ''
  let tab = 0
  let cursors = [0]
  let batch: MessageChannel | undefined
  let scanned = 0
  let resolutions = 0
  let updates = 0

  function dismiss() {
    review.close()
    pending?.source.focus()
    pending = undefined
  }
  function send(action: Action) {
    if (!sample || pending || sample.busy) return
    try {
      dispatch(action)
    } catch {
      notice.textContent = 'Request failed. Check your flight and try again.'
      notice.focus()
    }
  }
  function validate() {
    const action = pending?.action
    if (!sample || action?.type !== 'rename') return
    const name = sample.records.proposedName(action.id, alias.value)
    action.name = name ?? ''
    alias.ariaInvalid = String(!name)
    accept.disabled = !name || name === sample.records.entry(action.id)?.discovery?.name
    alias.ariaDescription = find('.hint').textContent = !name
      ? 'Use a unique alias with 1–48 letters, numbers, spaces, apostrophes, dots or hyphens.'
      : 'Only your journal alias changes.'
  }
  function ask(source: HTMLButtonElement, action: Request, title: string, detail: string) {
    if (!sample || !menu.open || pending || sample.busy || !menu.contains(source)) return
    pending = { action, source }
    review.ariaLabel = review.querySelector('h3')!.textContent = title
    review.ariaDescription = review.querySelector('p')!.textContent =
      adaptAutopilotPath(detail)
    const editing = action.type === 'rename'
    find('label').hidden = !editing
    alias.value = editing ? action.name : ''
    find('.hint').textContent = ''
    accept.textContent = editing
      ? 'Apply alias'
      : action.tradeIn
        ? 'Confirm trade-in'
        : 'Buy upgrade'
    accept.disabled = false
    validate()
    review.showModal()
    if (editing) {
      alias.focus()
      alias.select()
    } else cancel.focus()
  }

  function clearSelection() {
    reading?.abort()
    reading = undefined
    selected = ''
    article.hidden = true
    plate.replaceChildren()
    facts.replaceChildren()
    menu.classList.remove('detail')
    results.querySelector('[aria-current]')?.removeAttribute('aria-current')
  }
  async function select(row: HTMLButtonElement, open: boolean) {
    if (!sample) return
    clearSelection()
    const id = row.value
    const entry = sample.records.entry(id)!
    const d = entry.discovery
    selected = id
    row.ariaCurrent = 'true'
    article.hidden = false
    menu.classList.toggle('detail', open)
    article.scrollTop = 0
    find('article small').textContent = d
      ? d.first
        ? 'Journal alias · First survey'
        : 'Journal alias · Surveyed'
      : 'Visited · no survey'
    find('article h3').textContent = d?.name ?? id
    find('article code').textContent = d ? 'ID · ' + id : ''
    rename.hidden = !d
    retry.hidden = true
    evidence(find('.log'), entry, sample.history)
    lookup.textContent = d ? 'Looking up model…' : 'Scan this object to record physical details.'
    if (open) article.focus()
    if (!d) return
    reading = new AbortController()
    const request = reading.signal
    resolutions++
    try {
      const resolved = await sample.resolve(id, request)
      if (request.aborted) return
      if (
        resolved &&
        resolved.body.id === id &&
        (resolved.body.kind === 'star' ? resolved.star?.id === id : !resolved.star) &&
        physical(facts, plate, sample.records.entry(id, resolved)!)
      ) {
        lookup.textContent = ''
        return
      }
      lookup.textContent = 'Model unavailable for this ID.'
    } catch {
      if (request.aborted) return
      lookup.textContent = 'Lookup failed. Your survey is still available.'
    }
    retry.hidden = false
  }

  function current() {
    return results.querySelector<HTMLButtonElement>('[aria-current]')
  }
  function list() {
    const row = current() ?? search
    clearSelection()
    row.focus()
  }
  function cancelSearch() {
    if (batch) batch.port1.onmessage = null
    batch?.port1.close()
    batch?.port2.close()
    batch = undefined
  }

  // Keep only page offsets. A rare search can span the entire ledger, so
  // yield between batches and stop as soon as the next page is known.
  function page(keep = '', open = false) {
    if (!sample) return
    cancelSearch()
    clearSelection()
    results.replaceChildren()
    previous.disabled = cursors.length === 1
    next.disabled = true
    find('.browse').hidden = tab === 2
    find('.store').hidden = tab !== 2
    find('.offers').replaceChildren()
    tabs.forEach((b, i) => (b.ariaPressed = String(i === tab)))
    const { records } = sample
    if (tab === 2) {
      const payload = sample.outfit?.payload
      find('.fitted').textContent =
        payload === 'spectrometer'
          ? ' Scanner figures include your spectrometer.'
          : payload === 'relay'
            ? ' Jump figures include your relay.'
            : ''
      const rank = rankFor(sample.merit)
      find('.rank').textContent = rank.scanner
        ? `${rank.name} bonus included · +${rank.scanner}% scan speed and range` +
          (rank.drive ? ` · −${rank.drive}% jump fuel and cooldown` : '')
        : ''
      upgrades(find('.offers'), sample, ask)
      scrollCue.refresh()
      return
    }
    scrollCue.refresh()
    const ids = tab ? records.visitedIds : records.discoveredIds
    const key = search.value.normalize('NFC').trim().toUpperCase()
    let i = cursors.at(-1)!
    status.textContent = 'Searching…'
    const rows: HTMLButtonElement[] = []
    function scan() {
      const end = Math.min(i + 1024, ids.length)
      for (; i < end; i++) {
        const id = ids[i]!
        scanned++
        const d = records.entry(id)!.discovery
        if (key && !id.toUpperCase().includes(key) && !d?.name.toUpperCase().includes(key)) continue
        if (rows.length === pageSize) {
          next.disabled = false
          next.value = String(i)
          break
        }
        const row = document.createElement('button')
        row.value = id
        row.innerHTML = '<strong></strong><code></code>'
        row.querySelector('strong')!.textContent = d?.name ?? id
        row.querySelector('code')!.textContent = d ? id : 'Visit only'
        rows.push(row)
      }
      if (i < ids.length && next.disabled) {
        // Queue a task without the nested timer clamp on long searches.
        batch ??= new MessageChannel()
        batch.port1.onmessage = scan
        batch.port2.postMessage(null)
        return
      }
      cancelSearch()
      results.append(...rows)
      results.scrollTop = 0
      status.textContent = rows.length
        ? `Page ${cursors.length} · ${rows.length} shown`
        : key
          ? 'No matches'
          : tab
            ? 'No visits yet'
            : 'No surveys yet'
      if (!rows.length) results.textContent = key ? 'Try another alias or ID.' : records.objective
      const chosen = rows.find((r) => r.value === keep)
      if (chosen) void select(chosen, open)
      else if (rows[0] && !narrow.matches) void select(rows[0], false)
    }
    scan()
  }

  function section(index: number) {
    tab = index
    search.value = ''
    cursors = [0]
    page()
  }
  function escape() {
    if (pending) dismiss()
    else if (narrow.matches && menu.classList.contains('detail')) list()
    else send({ type: 'panel', panel: 'flight' })
  }
  menu.addEventListener(
    'click',
    (event) => {
      const source = (event.target as Element).closest('button')
      if (
        !sample ||
        !source ||
        source.disabled ||
        source.closest('[hidden]') ||
        review.open !== review.contains(source)
      )
        return
      if (source === back) send({ type: 'panel', panel: 'flight' })
      else if (tabs.includes(source)) section(tabs.indexOf(source))
      else if (source === previous || source === next) {
        if (source === previous) cursors.pop()
        else cursors.push(Number(next.value))
        page()
        search.focus()
      } else if (results.contains(source)) void select(source, true)
      else if (source === retry) void select(current()!, true)
      else if (source === button('.list')) list()
      else if (source === rename) {
        const name = sample.records.entry(selected)!.discovery!.name
        ask(
          source,
          { type: 'rename', id: selected, name },
          'Rename discovery',
          `${name} · ${selected}`,
        )
      } else if (source === cancel) dismiss()
      else if (source === accept && pending) {
        validate()
        if (accept.disabled) return
        const { action } = pending
        dismiss()
        send(action)
      }
    },
    { signal },
  )
  alias.addEventListener('input', validate, { signal })
  search.addEventListener(
    'input',
    () => {
      cursors = [0]
      page()
    },
    { signal },
  )
  for (const layer of [menu, review])
    layer.addEventListener(
      'cancel',
      (e) => {
        e.preventDefault()
        if (layer.open) escape()
      },
      { signal },
    )
  menu.addEventListener(
    'keydown',
    (e) => {
      if (e.isComposing) return
      if (e.key === 'Escape') {
        e.preventDefault()
        if (!e.repeat) escape()
      } else if (e.key === 'Enter' && e.target === alias) {
        e.preventDefault()
        if (!e.repeat) accept.click()
      } else if (e.key === 'Tab') {
        const layer = review.open ? review : menu
        tabCycle(e, layer, 'button:enabled,input:enabled,[tabindex="0"]')
      } else if (
        e.repeat &&
        (e.key === 'Enter' || (e.key === ' ' && !(e.target instanceof HTMLInputElement)))
      )
        e.preventDefault()
    },
    { signal },
  )

  host.append(menu)
  return {
    update(value: JournalSample) {
      if (signal.aborted || value === sample) return
      const reset =
        !sample || sample.records.mode !== value.records.mode || sample.panel !== value.panel
      const refitted =
        tab === 2 &&
        (value.outfit?.payload ?? 'standard') !== (sample?.outfit?.payload ?? 'standard')
      const rankChanged = tab === 2 && rankFor(value.merit) !== rankFor(sample?.merit)
      const changed = reset || value.records !== sample?.records || refitted || rankChanged
      const stale = pending && (changed || value.busy || value.history !== sample?.history)
      if (stale) dismiss()
      const refresh =
        changed || value.history !== sample?.history || (tab === 2 && value.busy !== sample?.busy)
      sample = value
      updates++
      const { records, busy } = value
      find('header small').textContent = flightNames[records.mode]
      find('.funds').textContent =
        `${records.data} data · ${records.resources} resource${records.resources === 1 ? '' : 's'}`
      tabs[0]!.textContent = 'Surveyed ' + records.discoveredIds.length
      tabs[1]!.textContent = 'Visited ' + records.visitedIds.length
      rename.disabled = back.disabled = !!busy
      notice.textContent = [
        stale && `${refitted ? 'Payload' : rankChanged ? 'Rank' : 'Record'} changed. Review again.`,
        busy && 'Working…',
        value.notice,
      ]
        .filter(Boolean)
        .join(' ')
      if (reset) section(value.panel === 'upgrades' ? 2 : 0)
      else if (refresh) page(selected, menu.classList.contains('detail'))
      if (!menu.open) menu.showModal()
      if (
        notice.textContent &&
        !pending &&
        (refresh || busy || !menu.contains(document.activeElement))
      )
        notice.focus()
      else if (
        !menu.contains(document.activeElement) ||
        (document.activeElement === notice && !notice.textContent)
      )
        back.focus()
    },
    stats: () => ({
      updates,
      scanned,
      resolutions,
      selected,
      rows: results.childElementCount,
      confirming: !!pending,
    }),
    dispose() {
      if (signal.aborted) return
      lifetime.abort()
      sample = undefined
      cancelSearch()
      clearSelection()
      dismiss()
      find('.offers').replaceChildren()
      menu.close()
      menu.remove()
    },
  }
}
