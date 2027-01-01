import type {
  Action,
  Dispatch,
  FlightMenu,
  MenuSample,
  Mode,
  SandboxOrbit,
  SlotHeader,
} from '../core/contracts'
import { readSeed, rerollSeed } from '../core/flightStart'
import { practiceGap, practiceWorld } from '../flight/practiceWorlds'
import type { SaveDetails } from '../game/saveDetails'
import type { Service } from '../game/sandbox'
import { solarSystem } from '../universe'
import styles from './flightMenu.css?inline'
import cueStyles from './scrollCue.css?inline'
import { attachSpotCopy } from './copySpot'
import { attachTransfers, checkExit, type TransferMenu } from './flightCloud'
import { adaptAutopilotPath, attachScrollCue, followAutopilotPath, write } from './readings'
import {
  choiceDescription,
  flightNames as names,
  matchingPreviews,
  saveDescription,
} from './saveDescription'
import { tabCycle } from './tabCycle'
import { preservedDialog } from './flightMenuPreserved'
import {
  matchesFlight,
  recoveryDialog,
  recoveryTarget,
  reviewable,
  type RecoveryTarget,
} from './flightMenuRecovery'

const modes = ['sol', 'unknown', 'sandbox'] as const
const orbits = {
  earth: 'Earth',
  moon: 'Moon',
  mars: 'Mars',
  jupiter: 'Jupiter',
  saturn: 'Saturn',
} satisfies Record<'earth' | SandboxOrbit, string>
const orbitChoices = `<fieldset class="orbits">
  <legend>Sandbox starting orbit</legend>
  <div>${Object.entries(orbits)
    .map(
      ([id, name]) => `
    <label><input type="radio" name="orbit" value="${id}" ${id === 'earth' ? 'checked' : ''}>
      <span class="${id}" aria-hidden="true"></span>${name}</label>`,
    )
    .join('')}</div>
</fieldset>`
const services = [
  ['refuel', 'Refuel', 'Fill the tank to 18,000 kg.'],
  [
    'repair',
    'Repair hull and shield',
    'Restore the hull, fit 24 kg of shielding and cool to 300 K.',
  ],
  ['resetDrive', 'Reset jump drive', 'Clear the cooldown. Your next jump still uses fuel.'],
] as const
type Choice = Action | { type: 'service'; command: Service }
function launchButton(slot: Mode, title: string, description: string) {
  return `<button class="launch" data-mode="${slot}">
    <span><strong>${title}</strong><span>${description}</span><span class="replacing"></span></span>
    <span aria-hidden="true">›</span></button>`
}
const seedHelp =
  'Reuse a seed for the same galaxy. Reroll picks a new seed without starting a flight.'

function slotFor(sample: Pick<MenuSample, 'slots'>, mode: Mode) {
  const matches = sample.slots.filter((s) => s.mode === mode)
  const slot = matches[0]
  if (!slot || matches.length !== 1) return
  const { revision, seed, time } = slot
  if (revision === 0 && seed === null && time === null) return slot
  if (
    Number.isSafeInteger(revision) &&
    revision > 0 &&
    seed !== null &&
    Number.isInteger(seed) &&
    seed >= 0 &&
    seed <= 0xffffffff &&
    Number.isFinite(time)
  )
    return slot
}

// Static orbital diagram. Never interpret a notice or saved value as markup.
const orbit = `<svg aria-hidden="true" viewBox="0 0 320 200" fill="none">
  <g stroke="currentColor">
    <circle cx="215" cy="118" r="66" fill="#173350"/>
    <path d="M161 80a66 66 0 0 1 106 78c13-56-37-101-106-78" fill="currentColor"/>
    <circle cx="215" cy="118" r="72" opacity=".35"/>
    <path d="M143 118h-16m144-60 11-11m-11 131 11 11"/>
    <g transform="rotate(-24 215 118)">
      <ellipse cx="215" cy="118" rx="126" ry="35" stroke-dasharray="3 5" opacity=".5"/>
      <path d="M89 118a126 35 0 0 0 252 0"/>
      <circle cx="115" cy="139" r="5" fill="var(--gold)" stroke="none"/>
    </g>
    <path d="M60 95v12m-6-6h12M124 35v6m-3-3h6M42 153v4m-2-2h4M88 59v3m-1-1h3"/>
  </g></svg>`

const template = `
<header>
  ${orbit}
  <div class="line"><small><span aria-hidden="true">Ⅱ &nbsp;</span>Flight paused</small><button class="back" autofocus>Return to flight</button></div>
  <h2></h2><div class="current"></div>
  <div class="line"><button class="atlas">Galaxy atlas</button></div>
</header>
<div class="autosave" role="status" aria-atomic="true"></div>
<div class="notice" tabindex="-1" role="status" aria-atomic="true"></div>
<nav aria-label="Manage flights"><button aria-pressed="true">Saved flights</button><button aria-pressed="false">New flight</button><button aria-pressed="false">Landing</button></nav>
<section aria-label="On this device">
  ${modes
    .map(
      (mode) => `<div class="row" data-slot="${mode}" role="group" aria-label="${names[mode]}">
    <div class="slotInfo">
      <div class="slotHeading"><strong>${names[mode]}</strong><span hidden>Active slot</span></div>
      <div class="record"></div>
    </div>
    <div class="line"><button aria-label="Load ${names[mode]}">Load</button>
    <button class="prepareRecovery" hidden>Review recovery</button>
    <button class="backup" aria-label="Export ${names[mode]}">Export</button>
    <button class="listPreserved" aria-label="Preserved copies · ${names[mode]}" aria-description="Export older flights kept separately from your backup." hidden>Preserved copies</button></div>
    <div class="restoreOptions">
      <button class="restorePrevious" aria-haspopup="dialog" hidden></button>
      <button class="restoreRetry" aria-label="Restore saved retry · ${names[mode]}" aria-haspopup="dialog" hidden>Restore saved retry</button>
      <button class="rewind" aria-label="Earlier checkpoint · ${names[mode]}" hidden>Earlier checkpoint</button>
    </div>
  </div>`,
    )
    .join('')}
  <p>Each Exploration start has its own autosave. Sandbox saves separately.</p>
</section>
<div class="startOptions" hidden>
  <fieldset class="flightModes" aria-label="Flight mode">
    <label><input type="radio" name="flightMode" value="exploration" checked>Exploration</label>
    <label><input type="radio" name="flightMode" value="sandbox">Sandbox</label>
  </fieldset>
  <div class="line"><label>Seed <input inputmode="numeric" autocomplete="off" spellcheck="false"></label>
    <button class="reroll" aria-label="Reroll seed">Reroll</button></div>
  <p class="seedHelp">${seedHelp}</p>
  <div class="validation" role="status"></div>
</div>
<section class="newFlight" aria-label="Start a new flight" hidden>
  <div class="explorationStart" role="group" aria-label="Exploration starting point">
    <p>Choose where to start. Survey worlds and collect dust to earn upgrades.</p>
    ${launchButton('sol', 'Earth', 'Recommended for your first flight. Learn the controls and fly to the Moon.')}
    ${launchButton('unknown', 'The Great Unknown', 'Your seed picks a distant home. Unlock the jump drive first to reach other stars.')}
  </div>
  <div class="sandboxStart" hidden>
    ${orbitChoices}
    ${launchButton('sandbox', 'Sandbox', 'All upgrades and free service. Flying still uses fuel.')}
  </div>
  <p>Each slot keeps one previous local save. Review it in Saved flights before starting over.</p>
</section>
<section class="practice" aria-label="Landing practice" hidden>
  <strong>New Sandbox flight</strong>
  <p>Start ${practiceGap} m above the ground. Rate hold uses fuel to hover. Set a descent speed or fly manually.</p>
  <fieldset aria-label="Landing site">
    <label>World <select></select></label>
    <div class="siteChoice">
      <label><input type="radio" name="site" value="sunlit" checked>Sunlit site</label>
      <label><input type="radio" name="site" value="custom">Coordinates</label>
    </div>
    <div class="coordinates" hidden>
      <div class="line">
        <label>Latitude (°)<input name="latitude" autocomplete="off" spellcheck="false" placeholder="−90 to 90"></label>
        <label>Longitude (°)<input name="longitude" autocomplete="off" spellcheck="false" placeholder="−180 to 180"></label>
      </div>
      <p>Use negative degrees for south and west. Your site may be in darkness.</p>
      <div class="validation" role="status"></div>
    </div>
  </fieldset>
  <p class="tip"></p>
  <button class="primary practiceStart">Practice landing</button>
</section>
<div class="scrollCue" aria-hidden="true" hidden>More ↓</div>
<dialog class="review" role="alertdialog">
  <h3></h3><p></p><p class="risk" hidden></p>
  <div class="line"><button autofocus>Cancel</button><button class="primary accept"></button></div>
</dialog>`

function degrees(input: HTMLInputElement, limit: number) {
  const text = input.value.trim().replace('−', '-').replace(',', '.')
  const value = /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN
  const valid = Math.abs(value) <= limit
  input.ariaInvalid = String(!valid)
  return valid ? value : undefined
}

function checkpointWarning(mode: Mode) {
  return `Flying from here replaces your ${names[mode]} save. You’ll lose progress made since the checkpoint.`
}

/** The journey checks the selected revision or checkpoint ID again before load. */
export function createFlightEnd(
  root: HTMLElement,
  cause: string,
  body: string,
  integrity: number,
  mode: Mode,
  actions: {
    retry(): void
    recover?(): void
    load(mode: Mode, checkpoint?: true): void
    start(): void
  },
  details?: TransferMenu['player']['details'],
  hasCheckpoint?: TransferMenu['player']['hasCheckpoint'],
  retryNote?: string,
) {
  const card = document.createElement('dialog')
  card.className = 'flight-menu flight-ended'
  card.ariaLabel = 'Flight ended'
  card.innerHTML = `<header>
    <small></small><h2 tabindex="-1" autofocus>Flight ended</h2>
    <p></p>
  </header>
  <div role="status" class="notice"></div>
  <div class="choices">
    <button class="rewind" hidden aria-describedby="rewind-note">Load earlier checkpoint</button>
    <p id="rewind-note" hidden></p>
    <button class="recover" aria-label="Recover" hidden>Recover<span></span></button>
    <div class="loadSlot" hidden>
      <select aria-label="Saved flight"></select>
      <div class="record"></div>
      <button>Load save</button>
    </div>
    <button class="retry" aria-describedby="retry-note">Try again</button>
    <p id="retry-note"><span class="retryLead"></span><span class="backupNote" hidden> Restore previous local save keeps the flight before your first retry. If you earn progress on a retry, use Restore saved retry to bring it back after trying again.</span></p>
    <button class="start">New flight</button>
  </div>`
  const style = document.createElement('style')
  style.textContent = styles
  card.prepend(style)
  const reading = `${body} · Hull ${Math.floor(integrity * 100)}%`
  const reason = cause.replace(/ · flight ended$/i, '')
  card.querySelector('small')!.textContent = reading
  card.querySelector('p')!.textContent = reason
  card.ariaDescription = reading + '. ' + reason
  const status = card.querySelector<HTMLElement>('.notice')!
  const row = card.querySelector<HTMLElement>('.loadSlot')!
  const choice = row.querySelector('select')!
  const record = row.querySelector<HTMLElement>('.record')!
  const buttons = card.querySelectorAll('button')
  const recover = card.querySelector<HTMLButtonElement>('.recover')!
  const rewind = card.querySelector<HTMLButtonElement>('.rewind')!
  const rewindNote = card.querySelector<HTMLElement>('#rewind-note')!
  card.querySelector<HTMLElement>('#retry-note .retryLead')!.textContent =
    retryNote ?? `Restart ${names[mode]} with a fresh ship and journal.`
  const backupNote = card.querySelector<HTMLElement>('#retry-note .backupNote')!
  const retry = card.querySelector<HTMLButtonElement>('.retry')!
  const explanation = card.querySelector<HTMLElement>('#retry-note')!
  const load = row.querySelector('button')!
  const lifetime = new AbortController()
  const { signal } = lifetime
  let saves: readonly SlotHeader[] = []
  let picked: string = mode
  let ownCopy = false
  let retryFirst = false
  function describe() {
    const slot = saves.find((s) => s.mode === choice.value)
    const saved = slot && details?.(slot)
    const text = saved ? saveDescription(saved) : ''
    record.textContent = text
    record.hidden = !text
    choice.ariaDescription = load.ariaDescription = text
    rewind.hidden = !slot || !hasCheckpoint?.(slot)
    rewindNote.hidden = rewind.hidden
    rewindNote.textContent = slot && !rewind.hidden ? checkpointWarning(slot.mode) : ''
    load.textContent =
      retryFirst && slot
        ? `Load ${names[slot.mode]}`
        : rewind.hidden
          ? 'Load save'
          : saved?.unchecked
            ? 'Resume flight'
            : 'Resume approach'
    // The select falls back to another flight when this one has no save.
    // Keep that flight available without recommending it or its checkpoint.
    let primary
    if (slot?.mode === mode && !rewind.hidden) primary = rewind
    else if (ownCopy && !recover.hidden) primary = recover
    else if (slot?.mode === mode) primary = load
    else if (retryFirst) primary = retry
    for (const button of buttons) button.classList.toggle('primary', button === primary)
  }
  choice.addEventListener(
    'change',
    () => {
      picked = choice.value
      describe()
    },
    { signal },
  )
  retry.addEventListener('click', actions.retry, { signal })
  rewind.addEventListener(
    'click',
    () => {
      const selected = saves.find((s) => s.mode === choice.value)
      if (selected && hasCheckpoint?.(selected)) actions.load(selected.mode, true)
    },
    { signal },
  )
  if (actions.recover) recover.addEventListener('click', actions.recover, { signal })
  load.addEventListener(
    'click',
    () => {
      const selected = modes.find((m) => m === choice.value)
      if (selected) actions.load(selected)
    },
    { signal },
  )
  card.querySelector('.start')!.addEventListener('click', actions.start, { signal })
  card.addEventListener('cancel', (event) => event.preventDefault(), { signal })
  root.append(card)
  card.showModal()
  return {
    update(
      slots: readonly SlotHeader[],
      busy: boolean,
      notice: string,
      copy?: SaveDetails & { mode: Mode },
    ) {
      recover.hidden = !copy || !actions.recover
      recover.querySelector('span')!.textContent = recover.ariaDescription = copy
        ? names[copy.mode] + ' · ' + saveDescription(copy)
        : ''
      choice.replaceChildren()
      for (const m of modes) {
        if (slotFor({ slots }, m)?.revision)
          choice.add(new Option(names[m], m, false, m === picked))
      }
      saves = slots
      const current = slotFor({ slots }, mode)
      backupNote.hidden = !current?.revision
      ownCopy = copy?.mode === mode
      // An unavailable slot or unfinished recovery check isn't proof of an empty flight.
      // Once proven, a restart's own progress or failure doesn't change the advice.
      const first = current?.revision === 0 && !ownCopy && (retryFirst || !notice)
      if (retryFirst !== first) {
        retryFirst = first
        const focused = document.activeElement === retry
        if (first) rewind.before(retry, explanation)
        else row.after(retry, explanation)
        if (focused) retry.focus({ preventScroll: true })
      }
      describe()
      row.hidden = !choice.length
      choice.disabled = busy || choice.length < 2
      for (const button of buttons) button.disabled = busy
      status.textContent = notice
    },
    dispose() {
      lifetime.abort()
      card.close()
      card.remove()
    },
  }
}

export function createFlightMenu(
  root: HTMLElement,
  dispatch: Dispatch,
  service?: (command: Service) => void,
  transfers?: TransferMenu,
  spot?: { getLink: () => string; description: string },
  ended = false,
  leaveRisk?: () => string,
  rewindFrom?: SlotHeader,
): FlightMenu {
  const menu = document.createElement('dialog')
  menu.className = 'flight-menu'
  menu.ariaLabel = 'Flight menu'
  menu.innerHTML = template
  const style = document.createElement('style')
  style.textContent = styles + cueStyles
  menu.prepend(style)
  const find = (selector: string) => menu.querySelector<HTMLElement>(selector)!
  const button = (selector: string) => menu.querySelector<HTMLButtonElement>(selector)!
  const back = button('.back')
  const autosave = find('.autosave')
  const atlas = button('.atlas')
  let copy: ReturnType<typeof attachSpotCopy> | undefined
  if (spot) {
    const share = document.createElement('button')
    share.textContent = 'Copy link'
    share.title = share.ariaDescription = spot.description
    atlas.after(share)
    copy = attachSpotCopy(share, spot.getLink)
  }
  const seed = menu.querySelector<HTMLInputElement>('.startOptions input[inputmode]')!
  const modePicker = menu.querySelector<HTMLFieldSetElement>('.flightModes')!
  const sandbox = modePicker.querySelector<HTMLInputElement>('[value=sandbox]')!
  const field = menu.querySelector<HTMLFieldSetElement>('.orbits')!
  const practice = menu.querySelector<HTMLFieldSetElement>('.practice fieldset')!
  const practiceStart = button('.practiceStart')
  const world = practice.querySelector('select')!
  const custom = practice.querySelector<HTMLInputElement>('[value=custom]')!
  const lat = practice.querySelector<HTMLInputElement>('[name=latitude]')!
  const lon = practice.querySelector<HTMLInputElement>('[name=longitude]')!
  const worlds = solarSystem().bodies.filter(practiceWorld)
  const order = new Map([
    ['moon', 0],
    ['earth', 1],
    ['mars', 2],
  ])
  for (const body of worlds.sort((a, b) => (order.get(a.id) ?? 3) - (order.get(b.id) ?? 3)))
    world.add(new Option(body.name, body.id))
  const orbitTitle = find('[data-mode=sandbox] strong')
  function selection() {
    const value = field.querySelector<HTMLInputElement>(':checked')?.value
    return (Object.keys(orbits) as (keyof typeof orbits)[]).find((id) => id === value) ?? 'earth'
  }
  function labelOrbit() {
    orbitTitle.textContent = 'Sandbox · ' + orbits[selection()]
  }
  const notice = find('.notice')
  const review = menu.querySelector('dialog')!
  const cancel = review.querySelector('button')!
  const accept = button('.accept')
  const tab = document.createElement('button')
  const bay = document.createElement('section')
  if (service) {
    tab.textContent = 'Service'
    tab.ariaPressed = 'false'
    tab.hidden = bay.hidden = true
    bay.ariaLabel = 'Free Sandbox service'
    bay.innerHTML = '<p>Free Sandbox service · Changes apply to this flight only.</p>'
    find('nav').append(tab)
    review.before(bay)
  }
  const rows = modes.map((mode) => ({
    mode,
    row: find(`[data-slot="${mode}"]`),
    active: find(`[data-slot="${mode}"] .slotHeading span`),
    record: find(`[data-slot="${mode}"] .record`),
    load: button(`[data-slot="${mode}"] button`),
    prepare: button(`[data-slot="${mode}"] .prepareRecovery`),
    backup: button(`[data-slot="${mode}"] .backup`),
    rewind: button(`[data-slot="${mode}"] .rewind`),
    list: button(`[data-slot="${mode}"] .listPreserved`),
    restore: button(`[data-slot="${mode}"] .restorePrevious`),
    retry: button(`[data-slot="${mode}"] .restoreRetry`),
    hasBackup: undefined as boolean | undefined,
    retryDigest: undefined as string | undefined,
    launch: button(`[data-mode="${mode}"]`),
    replacing: find(`[data-mode="${mode}"] .replacing`),
  }))
  const lifetime = new AbortController()
  const { signal } = lifetime
  attachScrollCue(menu, find('.scrollCue'), signal, [
    menu,
    find('section'),
    find('.newFlight'),
    find('.practice'),
  ])
  followAutopilotPath(() => [autosave, notice, review, find('.review .risk')], signal)
  let sample: MenuSample
  const guard = transfers?.guard
  const entry = transfers && attachTransfers(root, find('section'), transfers, signal)
  if (entry) click(entry.button, () => entry.open(sample.mode))
  let updates = 0
  let pending:
    | { action: Choice; source: HTMLButtonElement; risk: string; loss: string; stalled: boolean }
    | undefined
  let servicing = false
  let requested: RecoveryTarget | undefined
  let recovery: ReturnType<typeof recoveryDialog> | undefined
  let returnFocus: Mode | undefined
  let collection: ReturnType<typeof preservedDialog> | undefined
  let listSource: HTMLButtonElement | undefined
  let inspected: MenuSample['slots'] | undefined
  let restoredCopy: { header: SlotHeader; separate: boolean } | undefined

  function restored(header: SlotHeader, separate: boolean) {
    restoredCopy = { header, separate }
  }

  function verifiedRestore() {
    const saved = guard?.replacement
    return saved &&
      saved !== 'check' &&
      saved.mode === sample.mode &&
      !sample.canRecover &&
      transfers?.player.current() &&
      !detailsChanged(saved, slotFor(sample, saved.mode))
      ? saved
      : undefined
  }

  // A backup or saved retry can outlive the current slot. Ask the archive
  // about each one independently, without decoding any flight files here.
  async function inspectCopies(player: TransferMenu['player'], slots: MenuSample['slots']) {
    inspected = slots
    for (const row of rows) {
      row.hasBackup = row.retryDigest = undefined
      row.restore.hidden = row.retry.hidden = true
    }
    // A hidden menu has no current slots. The visible menu will request
    // fresh metadata after reading the device saves again.
    if (document.hidden) return
    for (const row of rows) {
      const { mode, restore, retry } = row
      const [backup, attempt] = await Promise.all([
        player.hasBackup(mode, signal).catch(() => undefined),
        player.savedRetry(mode, signal).catch(() => null),
      ])
      if (signal.aborted || inspected !== slots) return
      row.hasBackup = backup
      restore.hidden = backup === false
      restore.textContent = backup ? 'Restore previous local save' : 'Check for a previous save'
      restore.ariaLabel = restore.textContent + ' · ' + names[mode]
      row.retryDigest = attempt?.digest
      retry.hidden = !attempt
      retry.ariaDescription = null
      if (attempt) {
        const slot = slotFor({ slots }, mode)
        const device = slot?.revision ? { ...player.details(slot), seed: slot.seed } : undefined
        const now = new Date()
        const saved = choiceDescription(mode, attempt, device ? [device] : [], now)
        const current = device && choiceDescription(mode, device, [attempt], now)
        retry.ariaDescription =
          saved +
          (current ? '. Current save · ' + current : '') +
          (saved === current ? '. ' + matchingPreviews : '')
      }
    }
  }

  function landingSite() {
    find('.coordinates').hidden = !custom.checked
    if (!custom.checked) return null
    const latitude = degrees(lat, 90)
    const longitude = degrees(lon, 180)
    const hint =
      latitude === undefined
        ? 'Enter a latitude from −90° to 90°.'
        : longitude === undefined
          ? 'Enter a longitude from −180° to 180°.'
          : ''
    find('.coordinates .validation').textContent = hint
    if (latitude === undefined || longitude === undefined) return undefined
    return { latitude, longitude }
  }

  function validate() {
    const valid = readSeed(seed.value) !== undefined
    const hint = valid ? '' : 'Use 1–10 digits, from 0 to 4294967295.'
    seed.ariaInvalid = String(!valid)
    find('.validation').textContent = hint
    seed.ariaDescription = hint || seedHelp
    for (const { launch } of rows) launch.disabled = !valid || sample.busy
    const site = landingSite()
    practiceStart.disabled = site === undefined || !valid || sample.busy
    find('.practice .tip').textContent =
      (world.value === 'moon'
        ? 'On the Moon, try −0.5 m/s for touchdown. '
        : world.value === 'earth'
          ? 'Choose dry land away from the coast. One tank cannot reach orbit. Settle promptly to save fuel for the climb above 120 km. '
          : world.value === 'venus' || world.value === 'titan'
            ? 'Dense air prevents an assisted climb to orbit. '
            : '') + 'Wait for the pads to settle before lifting off again.'
    return { valid, site }
  }

  function dismiss() {
    const source = pending?.source
    pending = undefined
    review.close()
    source?.focus()
  }

  function send(action: Choice) {
    const withdraw = action.type === 'panel' && action.panel === 'menu'
    if (!menu.open || (sample.busy && !withdraw) || pending || recovery || collection) return
    try {
      if (action.type === 'service') {
        if (!service || sample.mode !== 'sandbox' || document.hidden || bay.hidden || servicing)
          return
        servicing = true
        service(action.command)
        if (!sample.busy) servicing = false
      } else dispatch(action)
    } catch {
      servicing = false
      requested = undefined
      notice.textContent = 'Request failed. Check your flight and try again.'
      notice.focus()
    }
  }

  function lossOnExit(action: Choice) {
    return !ended && (action.type === 'new' || action.type === 'resumeVoyage')
      ? (leaveRisk?.() ?? '')
      : ''
  }
  function describeRisk(risk: string, loss: string) {
    const warning = find('.review .risk')
    warning.textContent = adaptAutopilotPath([loss, risk].filter(Boolean).join('\n\n'))
    warning.hidden = !warning.textContent
    review.ariaDescription = [review.querySelector('p')!.textContent, warning.textContent]
      .filter(Boolean)
      .join('\n')
  }
  function ask(
    source: HTMLButtonElement,
    action: Choice,
    heading: string,
    message: string,
    label: string,
    risk = '',
  ) {
    if (!menu.open || pending || source.disabled || sample.busy) return
    pending = { action, source, risk, loss: lossOnExit(action), stalled: false }
    review.ariaLabel = find('h3').textContent = heading
    review.querySelector('p')!.textContent = message
    describeRisk(risk, pending.loss)
    accept.textContent = label
    accept.disabled = false
    review.showModal()
    cancel.focus()
  }
  function click(target: HTMLButtonElement, handle: () => void) {
    target.addEventListener(
      'click',
      () => {
        if (
          menu.open &&
          !requested &&
          !collection &&
          !recovery &&
          !sample.busy &&
          !target.disabled &&
          !target.closest('[hidden]') &&
          review.open === review.contains(target)
        )
          handle()
      },
      { signal },
    )
  }
  function active() {
    return `${names[sample.mode]} · Seed ${sample.seed}`
  }
  function details(slot: SlotHeader, seed = sample.seed) {
    const saved = saveDescription(transfers?.player.details(slot) ?? {})
    return slot.seed !== null && slot.seed !== seed ? saved + ' · Seed ' + slot.seed : saved
  }
  function leaveWarning(destination: Mode) {
    if (ended) return ''
    return destination === sample.mode
      ? '\n\nThis ends your current flight.'
      : `\n\nYou’ll leave ${names[sample.mode]}. These flights save separately.`
  }
  function reviewStart(
    source: HTMLButtonElement,
    action: Extract<Action, { type: 'new' }>,
    title: string,
    destination: string,
  ) {
    const { mode } = action
    const slot = slotFor(sample, mode)
    const backup = rows.find((row) => row.mode === mode)!.hasBackup
    const message =
      !slot || (sample.canRecover && sample.mode === mode)
        ? `Could not verify the ${names[mode]} save. Try Export in Saved flights first.`
        : slot.revision
          ? `Replacing · ${names[mode]}\n${details(slot, action.seed)}\n\nThe first autosave moves this flight to backup. Restore it from Saved flights.`
          : `This starts a new ${names[mode]} save.`
    const risk =
      slot?.revision === 0 || backup === false
        ? ''
        : backup
          ? 'The new backup replaces your previous local save.'
          : 'Any previous local save could be lost.'
    ask(
      source,
      action,
      title,
      destination + '\n\n' + message + leaveWarning(mode),
      'Start flight',
      risk,
    )
  }
  click(cancel, dismiss)
  click(accept, async () => {
    if (!pending) return
    const request = pending
    const { action } = request
    if (guard?.leaving && (action.type === 'new' || action.type === 'resumeVoyage')) {
      accept.disabled = true
      cancel.focus()
      const changed = await checkExit(guard.leaving, request.loss, request.stalled, signal)
      if (signal.aborted || pending !== request) return
      accept.disabled = false
      if (changed) {
        Object.assign(request, changed)
        describeRisk(request.risk, changed.loss)
        cancel.focus()
        return
      }
    } else if (lossOnExit(action) !== pending.loss) {
      pending.loss = lossOnExit(action)
      describeRisk(pending.risk, pending.loss)
      cancel.focus()
      return
    }
    dismiss()
    send(action)
  })
  const close = () => {
    if (guard?.writing) return
    if (guard?.replacement) back.focus()
    else send({ type: 'panel', panel: 'flight' })
  }
  click(back, () => {
    if (!guard?.replacement) return close()
    const saved = verifiedRestore()
    if (saved && !leaveRisk?.()) send({ type: 'resumeVoyage', mode: saved.mode })
    else {
      const load = rows.find((row) => row.mode === sample.mode)!.load
      selectTab(0)
      if (load.disabled || load.hidden) transfers?.refresh()
      else load.click()
    }
  })
  const cancelService = () => {
    if (servicing && sample.busy) send({ type: 'panel', panel: 'menu' })
  }
  back.addEventListener('click', cancelService, { signal })
  if (service) {
    for (const [command, label, detail] of services) {
      const source = document.createElement('button')
      source.className = 'launch'
      source.ariaLabel = label
      source.innerHTML = `<span><strong>${label}</strong><span>${detail}</span></span><span aria-hidden="true">›</span>`
      bay.append(source)
      click(source, () => {
        if (sample.mode !== 'sandbox' || document.hidden || sample.recovery) return
        ask(
          source,
          { type: 'service', command },
          label + '?',
          active() + '\n\n' + detail + '\n\nFree service. Your orbit stays unchanged.',
          'Confirm service',
        )
      })
    }
  }
  click(atlas, () => send({ type: 'panel', panel: 'galaxy' }))
  function retire() {
    const old = recovery
    recovery = undefined
    requested = undefined
    old?.dispose()
  }
  function finish(action: Action) {
    if (!recovery || !menu.open || !recovery.dialog.open || signal.aborted) return
    const valid = recovery.valid(sample) && !document.hidden
    retire()
    if (valid && action.type === 'panel') returnFocus = sample.mode
    send(valid ? action : { type: 'panel', panel: 'menu' })
  }
  function closeCollection() {
    if (!collection) return
    collection.dispose()
    collection = undefined
    send({ type: 'panel', panel: 'menu' })
    if (!sample.busy) {
      listSource?.focus()
      listSource = undefined
    }
  }
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden && pending?.action.type === 'service') dismiss()
      if (document.hidden) closeCollection()
      if (document.hidden && (requested || recovery)) {
        retire()
        send({ type: 'panel', panel: 'menu' })
      }
    },
    { signal },
  )
  for (const row of rows) {
    const { mode, launch, load, backup, prepare, list, rewind, restore, retry } = row
    click(restore, () => entry?.open(mode, restore, { type: 'backup', restored }))
    click(retry, () => {
      if (row.retryDigest)
        entry?.open(mode, retry, { type: 'retry', digest: row.retryDigest, restored })
    })
    click(list, () => {
      if (!sample.canListPreserved || sample.recovery || document.hidden) return
      listSource = list
      collection = preservedDialog(
        menu,
        mode,
        names[mode],
        dispatch,
        closeCollection,
        transfers?.player.configured ? 'Account & saves' : 'Import & restore',
      )
      collection.start()
    })
    click(prepare, () => {
      if (mode !== sample.mode || sample.recovery || document.hidden) return
      requested = recoveryTarget(sample)
      if (requested) send({ type: 'prepareRecovery', mode })
    })
    click(backup, () => send({ type: 'backupVoyage', mode }))
    click(rewind, () => {
      const slot = slotFor(sample, mode)
      if (!slot || !transfers?.player.hasCheckpoint(slot)) return
      ask(
        rewind,
        { type: 'resumeVoyage', mode, checkpoint: true },
        `Load earlier ${names[mode]} checkpoint?`,
        checkpointWarning(mode) + leaveWarning(mode),
        'Load checkpoint',
      )
    })
    click(load, () => {
      const slot = slotFor(sample, mode)
      if (!slot?.revision) return
      ask(
        load,
        { type: 'resumeVoyage', mode },
        `Load ${names[mode]}?`,
        details(slot) + leaveWarning(mode),
        'Load flight',
      )
    })
    click(launch, () => {
      if (!validate().valid) return
      const orbit = mode === 'sandbox' ? selection() : 'earth'
      const title = mode === 'sandbox' ? 'Sandbox · ' + orbits[orbit] : names[mode]
      reviewStart(
        launch,
        { type: 'new', mode, seed: Number(seed.value), ...(orbit !== 'earth' && { orbit }) },
        `Start ${title}?`,
        `Seed ${Number(seed.value)}`,
      )
    })
  }
  click(practiceStart, () => {
    const { valid, site } = validate()
    if (!valid || site === undefined) return
    const where = site ? `Latitude ${site.latitude}° · Longitude ${site.longitude}°` : 'Sunlit site'
    reviewStart(
      practiceStart,
      {
        type: 'new',
        mode: 'sandbox',
        seed: Number(seed.value),
        approach: { bodyId: world.value, site },
      },
      `Practice landing on ${world.selectedOptions[0]!.text}?`,
      `Sandbox · Seed ${Number(seed.value)}\n${where}`,
    )
  })
  practice.addEventListener(
    'input',
    () => {
      if (pending?.action.type === 'new') dismiss()
      validate()
    },
    { signal },
  )
  field.addEventListener(
    'change',
    () => {
      if (pending?.action.type === 'new') dismiss()
      labelOrbit()
    },
    { signal },
  )
  const tabs = menu.querySelectorAll<HTMLButtonElement>('nav button')
  function showStarts() {
    find('.explorationStart').hidden = sandbox.checked
    find('.sandboxStart').hidden = !sandbox.checked
  }
  modePicker.addEventListener(
    'change',
    () => {
      if (pending?.action.type === 'new') dismiss()
      showStarts()
    },
    { signal },
  )
  function selectTab(index: number) {
    menu.querySelectorAll<HTMLElement>(':scope > section').forEach((section, i) => {
      section.hidden = i !== index
      tabs[i]!.ariaPressed = String(i === index)
    })
    modePicker.hidden = find('.newFlight').hidden
    find('.startOptions').hidden = modePicker.hidden && find('.practice').hidden
  }
  if (ended) {
    find('header small').textContent = 'Flight ended'
    back.textContent = 'Back'
    selectTab(1)
  }
  tabs.forEach((tab, index) =>
    click(tab, () => {
      selectTab(index)
      tab.focus()
      tab.scrollIntoView({ block: 'start' })
    }),
  )
  seed.addEventListener(
    'input',
    () => {
      if (pending?.action.type === 'new') dismiss()
      validate()
    },
    { signal },
  )
  click(button('.reroll'), () => {
    seed.value = rerollSeed()
    validate()
    seed.focus()
  })

  function escape() {
    if (servicing) cancelService()
    else if (collection) closeCollection()
    else if (recovery) recovery.cancel()
    else if (requested && !sample.busy) {
      retire()
      send({ type: 'panel', panel: 'menu' })
    } else if (pending) dismiss()
    else close()
  }
  for (const dialog of [menu, review])
    dialog.addEventListener(
      'cancel',
      (e) => {
        e.preventDefault()
        if (dialog.open) escape()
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
      } else if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault()
      else if (e.key === 'Tab') {
        tabCycle(
          e,
          collection?.dialog ?? recovery?.dialog ?? (review.open ? review : menu),
          'button:enabled,select:enabled,input:enabled:not([type=radio]),input:enabled:checked',
        )
      }
    },
    { signal },
  )

  root.append(menu)
  return {
    update(value) {
      if (signal.aborted || value === sample) return
      const changed = sample?.mode !== value.mode || sample.seed !== value.seed
      if (collection && (changed || value.recovery || !collection.update(value))) {
        collection.dispose()
        collection = undefined
        listSource = undefined
      }
      // Recheck the entire displayed header, even if only its epoch changed.
      const action = pending?.action
      const mode =
        action?.type === 'resumeVoyage' || action?.type === 'new' ? action.mode : value.mode
      const obsolete =
        (recovery && !recovery.valid(value)) ||
        (requested && (!matchesFlight(requested, value) || (value.busy && !!value.recovery)))
      if (obsolete) retire()
      const stale =
        obsolete ||
        (action &&
          (changed ||
            value.busy ||
            sample.canRecover !== value.canRecover ||
            !!sample.recovery !== !!value.recovery ||
            detailsChanged(slotFor(sample, mode), slotFor(value, mode))))
      if (stale && pending) dismiss()
      sample = value
      if (!value.busy || changed) servicing = false
      const replaced = guard?.replacement
      const restoredSlot = verifiedRestore()
      if (service) {
        tab.hidden = value.mode !== 'sandbox' || !!replaced
        if ((changed || replaced) && !bay.hidden) {
          bay.hidden = true
          tab.ariaPressed = 'false'
          button('nav button').ariaPressed = 'true'
          find('section').hidden = false
        }
      }
      updates++
      if (changed) {
        seed.value = String(value.seed)
        modePicker.querySelector<HTMLInputElement>('[value=exploration]')!.checked = true
        showStarts()
        field.querySelector<HTMLInputElement>('[value=earth]')!.checked = true
        world.value = 'moon'
        practice.querySelector<HTMLInputElement>('[value=sunlit]')!.checked = true
        lat.value = lon.value = ''
        labelOrbit()
      }
      find('h2').textContent = names[value.mode]
      find('.current').textContent = restoredSlot
        ? 'Restored flight · Seed ' + restoredSlot.seed
        : (ended || replaced ? 'Last flight' : 'Active flight') + ' · Seed ' + value.seed
      write(
        autosave,
        restoredSlot
          ? names[value.mode] + ' restored. Load it or choose another flight.'
          : replaced
            ? 'Your open flight can no longer save. Check Saved flights or start a new flight.'
            : adaptAutopilotPath(value.autosave ?? ''),
      )
      const busy = value.busy
      seed.disabled = busy
      modePicker.disabled = busy
      field.disabled = busy
      practice.disabled = busy
      for (const control of menu.querySelectorAll('button')) {
        if (!collection?.dialog.contains(control)) control.disabled = busy
      }
      if (servicing) back.disabled = false
      // Both the atlas and Copy link describe the outgoing ship.
      find('header .line:last-of-type').hidden = ended || !!replaced
      atlas.disabled = busy || !value.canTravel
      if (transfers && !busy && inspected !== value.slots)
        void inspectCopies(transfers.player, value.slots)
      for (const {
        mode,
        row,
        active,
        record,
        load,
        backup,
        prepare,
        list,
        rewind,
        restore,
        retry,
        replacing,
      } of rows) {
        list.hidden = !value.canListPreserved
        list.disabled = restore.disabled = retry.disabled = busy || !!value.recovery
        const slot = slotFor(value, mode)
        const damaged = mode === value.mode && !!value.canRecover
        const empty = slot?.revision === 0
        active.hidden = ended || mode !== value.mode
        row.ariaCurrent = active.hidden ? null : 'true'
        row.classList.toggle('empty', empty)
        prepare.hidden = !!replaced || !damaged || !recoveryTarget(value)
        prepare.disabled = busy || prepare.hidden || !!value.recovery
        prepare.ariaDescription = names[mode] + ' · Unreadable save'
        load.hidden = empty || !prepare.hidden
        backup.hidden = empty
        record.textContent = !prepare.hidden
          ? 'Unreadable save · Export available'
          : !slot
            ? busy
              ? 'Checking save…'
              : 'Unavailable · Try Export'
            : slot.revision
              ? details(slot)
              : 'No local save'
        replacing.textContent = empty
          ? ''
          : (slot?.revision ? 'Start over · ' : '') + record.textContent
        load.disabled = busy || damaged || !slot?.revision
        rewind.hidden = !slot?.revision || !transfers?.player.hasCheckpoint(slot)
        rewind.disabled = busy || damaged
        backup.disabled = busy || empty
        load.ariaDescription = backup.ariaDescription = record.textContent
      }
      if (replaced) {
        const load = rows.find((row) => row.mode === value.mode)!.load
        back.textContent = restoredSlot
          ? 'Load restored flight'
          : load.disabled || load.hidden
            ? 'Check saves again'
            : 'Review current save'
        back.classList.add('primary')
      } else if (!ended) {
        back.classList.remove('primary')
        back.textContent = servicing ? 'Cancel service' : 'Return to flight'
      }
      validate()
      notice.textContent = adaptAutopilotPath(
        [busy && 'Working…', stale && 'Flight or save changed. Review again.', value.notice]
          .filter(Boolean)
          .join(' '),
      )
      if (!menu.open) menu.showModal()
      // A station shortcut requests the same review, after the normal slot inspection.
      if (rewindFrom && !busy) {
        const before = rewindFrom
        rewindFrom = undefined
        if (!document.hidden && !detailsChanged(before, slotFor(value, value.mode)))
          rows.find((row) => row.mode === value.mode)?.rewind.click()
        if (review.open) return
      }
      if (collection) return
      // The restored file is not the running flight. Reinspect it before
      // offering Load, just as for an import through the account panel.
      if (restoredCopy && !busy) {
        const { header, separate } = restoredCopy
        restoredCopy = undefined
        const source = rows.find((item) => item.mode === header.mode)!.load
        if (!source.disabled && !detailsChanged(header, slotFor(value, header.mode))) {
          const message = `${names[header.mode]} restored. Choose Load to play it.`
          notice.textContent = adaptAutopilotPath(
            [
              header !== restoredSlot && message,
              separate && 'Your backup is unchanged. Your previous flight is in Preserved copies.',
              value.notice,
            ]
              .filter(Boolean)
              .join(' '),
          )
          if (header === restoredSlot) back.focus()
          else source.focus()
          return
        }
      }
      if (listSource && !busy) {
        const source = listSource
        listSource = undefined
        if (!changed && !source.hidden && !source.disabled) {
          source.focus()
          return
        }
      }
      if (requested && !busy) {
        const target = requested
        requested = undefined
        const offer = reviewable(target, value)
        if (offer && !document.hidden) {
          recovery = recoveryDialog(menu, target, offer, active(), finish)
          return
        }
        if (!notice.textContent) notice.textContent = 'Recovery unavailable. Review the slot again.'
        notice.focus()
        return
      }
      if (recovery) return
      if (returnFocus) {
        const source = rows.find((row) => row.mode === returnFocus)?.prepare
        returnFocus = undefined
        if (!changed && !stale && source && !source.disabled) {
          source.focus()
          return
        }
      }
      if (busy || stale || (notice.textContent && document.activeElement === notice)) {
        notice.focus()
        if (busy) menu.scrollTop = 0
      } else if (
        !menu.contains(document.activeElement) ||
        (!notice.textContent && document.activeElement === notice)
      )
        back.focus()
    },
    stats: () => ({ updates, confirming: !!pending || !!recovery, busy: !!sample?.busy }),
    dispose() {
      if (signal.aborted) return
      lifetime.abort()
      copy?.dispose()
      collection?.dispose()
      collection = undefined
      retire()
      dismiss()
      menu.close()
      menu.remove()
    },
  }
}

function detailsChanged(before: SlotHeader | undefined, after: SlotHeader | undefined) {
  return (
    before?.revision !== after?.revision ||
    before?.seed !== after?.seed ||
    before?.time !== after?.time
  )
}
