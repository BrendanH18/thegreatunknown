import type { MissionBoard, MissionBrief, MissionCommand, MissionPanel } from '../core/contracts'
import { missionPlans, rankFor, ranks, reportLimit, sameMission } from '../core/missions'
import { missionPatch, rankPatch } from './missionArt'
import { adaptAutopilotPath, attachScrollCue, onAutopilotPathChange } from './readings'
import { tabCycle } from './tabCycle'
import styles from './missionPanel.css?inline'
import cueStyles from './scrollCue.css?inline'

const sections = ['Active', 'Board', 'Returns', 'Reports', 'Rank'] as const
type Section = (typeof sections)[number]
const pageSize = 6
const template = `
<header>
  <h2>Missions</h2>
  <div class="standing"></div>
  <button autofocus>Back to flight</button>
</header>
<nav aria-label="Mission sections"></nav>
<div class="notice" role="status"></div>
<div class="desk">
  <aside>
    <h3></h3>
    <input type="search" placeholder="Find world, system or ID" aria-label="Search missions" autocomplete="off" spellcheck="false" maxlength="256">
    <div class="choices"></div>
    <footer><button aria-label="Previous page">‹</button><span role="status"></span><button aria-label="Next page">›</button></footer>
    <div class="outlook"></div>
  </aside>
  <article tabindex="0"></article>
</div>
<div class="scrollCue" aria-hidden="true" hidden>More ↓</div>`

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const item = document.createElement(tag)
  item.className = className
  item.textContent = text
  return item
}

function button(label: string, click: () => void, style = '') {
  const control = node('button', label, style)
  control.onclick = click
  return control
}

function filed(time: number) {
  const date = new Date(Date.UTC(2000, 0, 1, 12) + Math.floor(time) * 1000)
  return Number.isFinite(date.getTime())
    ? date.toISOString().split('.')[0]!.replace('T', ' ') + ' TDB'
    : time + ' s from J2000 TDB'
}

function progress(merit: number) {
  const next = ranks.find((r) => r.merit > merit)
  const panel = node('div')
  panel.append(
    node('p', next ? `${next.merit - merit} merit to ${next.name}` : 'Highest rank reached'),
  )
  const bar = node('progress')
  bar.ariaLabel = next ? 'Merit toward ' + next.name : 'Highest rank'
  bar.max = next?.merit ?? merit
  bar.value = merit
  panel.append(bar)
  return panel
}

function progression(merit: number) {
  const rank = rankFor(merit)
  const panel = node('div', '', 'progression')
  panel.append(
    node('h3', rank.name),
    progress(merit),
    node(
      'p',
      'File reports to earn merit. Bonuses apply on top of fitted equipment. Jump savings require a drive.',
    ),
  )
  for (const r of ranks) {
    const row = node('div', '', 'tier')
    if (rank === r) row.ariaCurrent = 'step'
    const text = node('div')
    text.append(node('strong', r.name), node('span', ` · ${r.merit} merit`))
    if (r.scanner)
      text.append(
        node(
          'p',
          `Scan range and rate +${r.scanner}%` +
            (r.drive ? ` · Jump fuel and cooldown −${r.drive}%` : ''),
        ),
      )
    const unlocks = Object.values(missionPlans).filter((plan) => plan.requires === r.merit)
    if (r.merit && unlocks.length)
      text.append(node('p', 'Unlocks ' + unlocks.map((plan) => plan.title).join(' · ')))
    row.append(
      rankPatch(r.merit),
      text,
      node('small', rank === r ? 'Current' : merit > r.merit ? 'Earned' : ''),
    )
    panel.append(row)
  }
  return panel
}

function briefing(brief: MissionBrief, section: Section) {
  const { kind, bodyId, steps, completed, reward, result } = brief
  const report = section === 'Reports'
  const body = node('div', '', 'brief')
  const hero = node('div', '', 'insignia')
  const title = node('div')
  let state = report ? 'Filed' : 'On filing'
  if (section === 'Active')
    state =
      completed === steps.length ? 'Ready to file' : `${completed} of ${steps.length} complete`
  title.append(
    node('small', `${state} · +${reward} merit`),
    node('h3', brief.title),
    node('p', brief.system ? brief.destination + ' · ' + brief.system : brief.destination),
  )
  if (brief.catalogueName)
    title.append(node('p', 'Catalogue name · ' + brief.catalogueName, 'catalogue'))
  hero.append(missionPatch(kind, bodyId), title)
  body.append(hero)
  if (brief.filed !== undefined) body.append(node('p', 'Filed ' + filed(brief.filed)))
  body.append(node('p', adaptAutopilotPath(result || brief.description), 'summary'))
  const list = node('ol')
  steps.forEach((step, index) => {
    const done = index < completed
    const current = index === completed
    const row = node('li')
    if (current) row.ariaCurrent = 'step'
    const marker = node('span', done ? '✓' : String(index + 1))
    marker.role = 'img'
    marker.ariaLabel = done ? 'Completed' : 'Step ' + (index + 1)
    const text = node('div')
    text.append(node('strong', step.label))
    if (step.detail) text.append(node('p', adaptAutopilotPath(step.detail), 'reading'))
    if (current && step.hint) text.append(node('p', adaptAutopilotPath(step.hint)))
    row.append(marker, text)
    list.append(row)
  })
  body.append(list)
  return body
}

export function createMissionPanel(
  root: HTMLElement,
  send: (command: MissionCommand) => void,
): MissionPanel {
  const modal = node('dialog', '', 'mission-office')
  modal.ariaLabel = 'Missions'
  modal.innerHTML = template
  modal.prepend(node('style', styles + cueStyles))
  const back = modal.querySelector<HTMLButtonElement>('header button')!
  const nav = modal.querySelector('nav')!
  const status = modal.querySelector<HTMLElement>('.notice')!
  const aside = modal.querySelector('aside')!
  const search = aside.querySelector('input')!
  const choices = aside.querySelector<HTMLElement>('.choices')!
  const orders = new WeakMap<Element, MissionBrief>()
  const pager = aside.querySelector('footer')!
  const [prev, next] = pager.querySelectorAll('button')
  const article = modal.querySelector('article')!
  const lifetime = new AbortController()
  const scrollCue = attachScrollCue(
    article,
    modal.querySelector<HTMLElement>('.scrollCue')!,
    lifetime.signal,
  )
  onAutopilotPathChange(() => {
    if (modal.open && !disposed && selected && section !== 'Rank') showBrief()
  }, lifetime.signal)
  const empty: MissionBoard = {
    active: null,
    merit: 0,
    offers: [],
    returns: [],
    reports: [],
    notice: '',
    searching: false,
  }
  let board = empty
  let section: Section = 'Board'
  let selected: MissionBrief | undefined
  let page = 0
  let rows: readonly MissionBrief[] = []
  let confirming = false
  let disposed = false
  let timer: number | undefined

  function reset(to: Section) {
    section = to
    search.value = ''
    selected = undefined
    rows = []
    page = 0
    confirming = false
    aside.scrollTop = 0
    article.scrollTop = 0
    modal.classList.remove('detail')
  }
  const tabs = sections.map((name) =>
    button(name, () => {
      reset(name)
      render()
      activeTab().focus()
    }),
  )
  const activeTab = () => tabs[sections.indexOf(section)]!
  nav.append(...tabs)

  function actions(brief: MissionBrief) {
    const group = node('div', '', 'actions')
    const { kind, bodyId, systemId, route } = brief
    function request(command: MissionCommand) {
      if (!modal.contains(group) || disposed) return
      for (const control of group.querySelectorAll('button')) control.disabled = true
      confirming = false
      send(command)
    }
    if (confirming) {
      group.role = 'alert'
      group.append(
        node(
          'p',
          'Discard progress on this mission? Discoveries and field notes stay in your log.',
        ),
        button('Keep mission', () => confirm(false), 'primary'),
        button('Confirm abandonment', () => request({ type: 'cancel' }), 'warn'),
      )
      return group
    }
    if (section === 'Active') {
      if (brief.completed === brief.steps.length)
        group.append(button('File report', () => request({ type: 'file' }), 'primary'))
      else group.append(button('Abandon mission', () => confirm(true), 'warn'))
    } else if (section !== 'Reports') {
      if (board.active) group.append(button('View active mission', () => tabs[0]!.click()))
      else
        group.append(
          button(
            'Accept mission',
            () => request({ type: 'accept', order: { kind, bodyId, systemId } }),
            'primary',
          ),
        )
    }
    if (route) {
      const link = button(route.label, () =>
        request({ type: 'route', bodyId: route.bodyId, systemId: route.systemId }),
      )
      if (section === 'Active') {
        link.className = 'primary'
        group.prepend(link)
      } else group.append(link)
    }
    return group
  }

  function confirm(value: boolean) {
    confirming = value
    showBrief()
    article.querySelector<HTMLButtonElement>(value ? '.primary' : '.warn')!.focus()
  }

  function showBrief() {
    const focus = document.activeElement
    const action =
      focus instanceof HTMLButtonElement && article.contains(focus) ? focus.textContent : null
    article.replaceChildren()
    if (!selected) return
    article.ariaLabel = selected.title
    if (!aside.hidden)
      article.append(
        button(
          '‹ Back to list',
          () => {
            modal.classList.remove('detail')
            choices.querySelector<HTMLButtonElement>('button[aria-pressed=true]')?.focus()
          },
          'list',
        ),
      )
    const brief = briefing(selected, section)
    brief.append(actions(selected))
    article.append(brief)
    scrollCue.refresh()
    if (action) {
      const control = [...article.querySelectorAll('button')].find(
        (item) => item.textContent === action,
      )
      const target = control ?? article
      target.focus()
    }
  }

  function noResults() {
    if (search.value.trim()) return 'No matches. Try a world name or ID.'
    if (section === 'Reports') return 'File your first mission to log a report here.'
    if (board.reports.length >= reportLimit) return 'Report log full.'
    if (section === 'Returns')
      return board.searching
        ? 'Looking up visited worlds…'
        : 'Visit and scan another world, then leave its orbit to unlock a return survey.'
    return 'No local missions. Check again at another planet or moon.'
  }

  function showPage() {
    const focus = document.activeElement
    const focused = focus && orders.get(focus)
    choices.replaceChildren()
    const start = page * pageSize
    const batch = rows.slice(start, start + pageSize)
    const prior = selected
    selected = (prior && batch.find((item) => sameMission(item, prior))) ?? batch[0]
    for (const item of batch) {
      const choice = button('', () => {
        selected = item
        modal.classList.add('detail')
        for (const row of choices.querySelectorAll('button'))
          row.ariaPressed = String(row === choice)
        showBrief()
        article.scrollTop = 0
        article.focus()
      })
      choice.ariaPressed = String(selected === item)
      const text = node('div')
      const revisit = section === 'Returns'
      text.append(node('strong', revisit ? item.destination : item.title))
      if (revisit)
        text.append(
          node('p', item.catalogueName ? item.catalogueName + ' · ' + item.system : item.system),
        )
      else if (section === 'Reports') text.append(node('p', item.destination))
      else {
        choice.ariaLabel = item.title
        if (item.steps[0]) text.append(node('p', item.steps[0].label, 'objective'))
      }
      choice.ariaDescription = '+' + item.reward + ' merit'
      choice.append(missionPatch(item.kind, item.bodyId), text, node('span', '+' + item.reward))
      orders.set(choice, item)
      choices.append(choice)
      if (focused && sameMission(item, focused)) choice.focus()
    }
    if (!batch.length) choices.append(node('p', noResults()))
    pager.hidden = rows.length <= pageSize
    prev!.disabled = page === 0
    next!.disabled = start + batch.length >= rows.length
    pager.querySelector('span')!.textContent =
      `${start + 1}–${start + batch.length} of ${rows.length}`
    article.hidden = !selected
    showBrief()
  }

  function browse() {
    const all =
      section === 'Board' ? board.offers : section === 'Returns' ? board.returns : board.reports
    const query = search.value.trim().normalize().toUpperCase()
    function present(matches: readonly MissionBrief[]) {
      rows = matches
      const prior = selected
      const index = prior ? rows.findIndex((item) => sameMission(item, prior)) : -1
      if (index < 0) modal.classList.remove('detail')
      page = Math.floor(Math.max(0, index) / pageSize)
      showPage()
    }
    if (!query) return present(all)
    // Search can span a whole voyage. Yield between batches and retire stale queries.
    let index = 0
    const matches: MissionBrief[] = []
    function scan() {
      const end = Math.min(index + 512, all.length)
      for (; index < end; index++) {
        const item = all[index]!
        if (
          [
            item.title,
            item.destination,
            item.catalogueName,
            item.system,
            item.bodyId,
            item.systemId,
          ].some((value) => value?.toUpperCase().includes(query))
        )
          matches.push(item)
      }
      if (index < all.length) timer = window.setTimeout(scan)
      else present(matches)
    }
    if (!selected) {
      choices.replaceChildren(node('p', 'Searching…'))
      article.hidden = pager.hidden = true
    }
    scan()
  }

  function render() {
    clearTimeout(timer)
    tabs[0]!.hidden = !board.active
    for (const tab of tabs) tab.ariaPressed = String(tab === activeTab())
    const { merit, active, notice, searching } = board
    modal
      .querySelector('.standing')!
      .replaceChildren(rankPatch(merit), node('span', `${rankFor(merit).name} · ${merit} merit`))
    const message = [notice, searching ? 'Checking return routes…' : ''].filter(Boolean).join(' ')
    if (status.textContent !== message) status.textContent = message
    aside.hidden = section === 'Rank' || section === 'Active'
    article.hidden = false
    if (section === 'Rank') {
      article.ariaLabel = 'Rank progression'
      article.replaceChildren(progression(merit))
      scrollCue.refresh()
    } else if (section === 'Active') {
      selected = active!
      showBrief()
    } else {
      search.hidden = section === 'Board'
      const outlook = aside.querySelector<HTMLElement>('.outlook')!
      outlook.hidden = section !== 'Board'
      if (!outlook.hidden) outlook.replaceChildren(progress(merit))
      aside.querySelector('h3')!.textContent =
        section === 'Board'
          ? (board.offers[0]?.destination ?? 'Local missions')
          : section === 'Returns'
            ? 'Revisit a world'
            : 'Filed reports'
      browse()
    }
  }

  function turn(delta: number) {
    page += delta
    aside.scrollTop = article.scrollTop = 0
    showPage()
    choices.querySelector('button')!.focus()
  }
  prev!.onclick = () => turn(-1)
  next!.onclick = () => turn(1)
  search.oninput = () => {
    clearTimeout(timer)
    selected = undefined
    article.scrollTop = 0
    browse()
  }
  back.onclick = () => send({ type: 'close' })
  function escape() {
    if (confirming) confirm(false)
    else send({ type: 'close' })
  }
  modal.oncancel = (event) => {
    event.preventDefault()
    if (modal.open) escape()
  }
  modal.onkeydown = (event) => {
    event.stopPropagation()
    if (event.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      if (!event.repeat) escape()
    } else if (event.key === 'Tab') tabCycle(event, modal, 'button:enabled,input,article')
    else if (event.repeat && event.target !== search && ['Enter', ' '].includes(event.key))
      event.preventDefault()
  }
  return {
    update(value) {
      if (disposed) return
      const opening = !modal.open
      const changed =
        board.active && value.active
          ? !sameMission(board.active, value.active)
          : board.active !== value.active
      if (changed) {
        const filed = !opening && value.reports.length > board.reports.length
        reset(value.active ? 'Active' : filed ? 'Reports' : 'Board')
      }
      if (value.active && value.active.completed === value.active.steps.length) confirming = false
      board = value
      render()
      if (opening) {
        root.append(modal)
        modal.showModal()
      } else if (changed || !modal.contains(document.activeElement)) activeTab().focus()
    },
    stats: () => ({ open: modal.open, section, page, count: rows.length }),
    dispose() {
      disposed = true
      lifetime.abort()
      scrollCue.dispose()
      clearTimeout(timer)
      modal.close()
      modal.remove()
      choices.replaceChildren()
      article.replaceChildren()
      board = empty
      selected = undefined
      rows = []
    },
  }
}
