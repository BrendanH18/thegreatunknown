import { flightPath, restart as restartFlight } from '../orbit-transfer/recovery'
import { phase } from '../pilot-release/mission'

export const shell = `
  <main data-stage="opening">
    <section class="ri-view" aria-label="Earth return view" tabindex="-1"></section>
    <div class="ri-console">
      <div class="ri-brief" role="status" aria-atomic="true">
        <h1>Earth return</h1>
        <p id="ri-advice">Preparing the view from orbit…</p>
      </div>
      <div class="ri-audio"></div>
      <div class="ri-actions">
        <div class="ri-tools" role="group" aria-label="Flight controls"></div>
        <div class="ri-deck">
          <div class="ri-decisions" role="group" aria-label="Pilot decisions"></div>
          <div class="ri-gauges"></div>
        </div>
      </div>
      <button class="ri-cancel" type="button">Cancel</button>
      <pre hidden></pre>
    </div>
  </main>`

const advice = {
  ready: [
    'Earth return',
    'Speed is now relative to Earth’s rotating surface. Begin return clears Meridian, then starts the 300 m/s deorbit burn.',
  ],
  clearing: ['Clearing the station', 'Thrusting sideways. Meridian is right behind you.'],
  planning: ['Planning the burn', 'Calculating a path into the atmosphere.'],
  deorbit: ['Leaving orbit', 'Burning against your direction of travel.'],
  coast: ['1,000× orbital coast', 'Time warp to the edge of the atmosphere.'],
  entry: ['Entering the atmosphere', 'Stand by for the braking window.'],
  brake: ['Brake for entry', 'Flight held. Fire the engine to slow down.'],
  aim: ['Turning retrograde', 'Pointing the engine into the flight path.'],
  braking: ['Braking', 'Shedding speed under power.'],
  fall: ['Free fall', 'Stand by for approach guidance.'],
  approach: ['Arm approach', 'Flight held. Engage guidance for powered descent.'],
  armed: ['Approach armed', 'Guidance is taking over the descent.'],
  tracking: ['Powered approach', 'Guidance is steadying your descent.'],
  deferred: [
    'Still descending',
    'Choose Descend or Climb before 830 m AGL or the return ends. Pause to read the options.',
  ],
  climbing: ['Climbing away', 'Rising 100 m under power.'],
  descending: ['Descending', 'Guidance will hold at 54 m.'],
  hover: ['Holding under power', 'Stabilising for ten seconds.'],
  checkpoint: ['Hover established', 'Lower to 16 m or climb away.'],
  lowering: ['Lowering', 'Approaching the landing point.'],
  gate: ['Ready to land', 'Set down on the pads or climb away.'],
  loading: ['Preparing to land', 'Holding while the landing area loads.'],
  descent: ['Final descent', 'Slowing for touchdown.'],
  settling: ['Touchdown', 'Engines off. Checking the landing gear.'],
  supported: ['Landed on Earth', 'Depart to lift off or watch the sunset.'],
  departing: ['Liftoff', 'Rising clear of the surface.'],
  choice: ['Clear of the ground', 'Ascend under power or cut thrust and coast for one second.'],
  arming: ['Preparing departure', 'Pause or change view to cancel.'],
  released: ['In flight', 'Clear of the landing gear.'],
  ascent: ['Powered ascent', 'Climbing to the hover decision.'],
  hold: ['Ascent held', 'Choose Hover to lift the pads to 20 m and hold under power.'],
  continuing: ['Hover armed', 'Pause or change view to cancel.'],
  target: ['Powered hover', 'Holding the landing pads 20 m above the surface.'],
  complete: ['Return complete', 'Landed, lifted off and held under power. Close to fly again.'],
  finished: ['Coast complete', 'Thrust cut. Flight ended in the air.'],
  away: ['Climb complete', 'You climbed away from the landing area.'],
  stopped: ['Ascent stopped', 'Guidance could not continue safely. Close to try again.'],
  refused: ['Return interrupted', 'Guidance could not keep a safe path. Close to try again.'],
  paused: ['Flight paused', 'Resume to continue from here.'],
}
const labels = {
  begin: 'Begin return',
  defer: 'Wait',
  ascent: 'Ascend',
  reverse: 'View',
}
const tools = ['speed', 'reverse', 'pause', 'resume', 'abort']
const persistent = ['pause', 'abort', 'speed', 'reverse']

// Estimate only on a held picture. The actual limit is ground clearance,
// not a wall clock, and the live region shouldn't announce every second.
function decisionBrief({ clearance, up }, paused) {
  const seconds = (clearance - 830) / -up
  const estimate =
    seconds > 0 && Number.isFinite(seconds)
      ? seconds < 1
        ? ' (less than 1 s)'
        : ` (about ${Math.floor(seconds)} s)`
      : ''
  const action = paused
    ? 'After Resume, descent continues in real time.'
    : 'Wait resumes descent in real time.'
  return [
    paused ? 'Flight paused' : 'Flight held · Take your time',
    'Descend to hover at 54 m. Climb ends the return 100 m higher. ' +
      `${action} Choose before 830 m AGL${estimate} or the return ends.`,
  ]
}

export function canWatch(page) {
  return (
    !page.done && !page.paused && page.picture.phase === 'supported' && !!page.picture.ship.landed
  )
}

export function instruments(root) {
  const doc = root.ownerDocument
  const get = (s) => root.querySelector(s)
  const trace = get('pre')
  const heading = get('h1')
  const hint = get('.ri-brief p')
  const buttonsByName = new Map()
  let layout, record
  function details() {
    if (!trace.hidden) trace.textContent = JSON.stringify(record, null, 2)
  }
  function describe([title, text]) {
    if (heading.textContent !== title) heading.textContent = title
    if (hint.textContent !== text) hint.textContent = text
  }
  function speed(fast, deciding = false) {
    const button = buttonsByName.get('speed')
    if (!button) return
    button.textContent = fast ? 'Fast assist' : 'Real time'
    button.setAttribute('aria-pressed', String(fast))
    button.disabled = deciding
    button.title = deciding
      ? 'Real time until you choose Descend or Climb'
      : fast
        ? 'Switch to real time'
        : 'Switch to fast assist'
  }
  function buttons(list, fast, deciding = false) {
    const key = list.join(' ')
    if (layout === key) return
    layout = key
    // Preserve live interrupts under a held finger. Revoke one-shot
    // commands when the offered decisions change, including during staging.
    for (const [name, b] of buttonsByName) {
      if (persistent.includes(name) && list.includes(name)) continue
      if (doc.activeElement === b) get('.ri-view').focus({ preventScroll: true })
      b.remove()
      buttonsByName.delete(name)
    }
    for (const name of list) {
      if (buttonsByName.has(name)) continue
      const b = doc.createElement('button')
      b.type = 'button'
      b.dataset.command = name
      b.textContent = labels[name] ?? name[0].toUpperCase() + name.slice(1)
      if (name === 'defer' || (deciding && name === 'resume'))
        b.setAttribute('aria-describedby', 'ri-advice')
      if (name === 'reverse') b.title = 'Cycle chase, close-up and cockpit views'
      if (name === 'pause' || name === 'resume') b.setAttribute('aria-keyshortcuts', 'Escape P')
      if (tools.includes(name)) {
        const bar = get('.ri-tools')
        const next = [...bar.children].find(
          (child) => tools.indexOf(child.dataset.command) > tools.indexOf(name),
        )
        bar.insertBefore(b, next ?? null)
      } else get('.ri-decisions').append(b)
      buttonsByName.set(name, b)
    }
    speed(fast, deciding)
  }
  return {
    buttons,
    speed,
    show(page, report, deciding = false) {
      const status = phase(page)
      if (
        status === 'refused' &&
        page.picture.notice === 'Final decision expired at 830 m clearance'
      )
        describe([
          'Decision expired',
          'The return ended at 830 m AGL without a Descend or Climb command. Close to try again.',
        ])
      else if (status === 'offer' || (status === 'paused' && deciding))
        describe(decisionBrief(page.picture, status === 'paused'))
      else if (status === 'refused' && page.picture.reason === 'Unstable landing')
        describe([
          'Landing stopped',
          'Stable ground support was not confirmed. Close to try again.',
        ])
      else if (status === 'refused' && page.picture.reason === 'Unseparated')
        describe(['Liftoff stopped', 'The gear did not clear the ground. Close to try again.'])
      else if (status === 'coast' && page.policy === 'coast')
        describe(['Coasting', 'Thrust cut. Watching the unpowered trajectory.'])
      else describe(advice[status] ?? ['Earth return', 'Follow the guidance to continue.'])
      record = { ...report, tick: page.picture.tick, phase: status }
      details()
    },
    toggle() {
      trace.hidden = !trace.hidden
      details()
    },
    finish(error, completed) {
      buttons([])
      trace.hidden = true
      root.dataset.stage = error ? 'error' : 'closed'
      if (error)
        describe(['Return interrupted', 'The flight could not continue. Start again from orbit.'])
      else
        describe([
          advice[completed]?.[0] ?? 'Flight ended',
          'Start again from orbit or choose another flight.',
        ])
      const restart = doc.createElement('button')
      restart.type = 'button'
      restart.dataset.command = 'restart'
      restart.textContent = 'Restart'
      const win = doc.defaultView
      const menu = doc.createElement('a')
      menu.href = flightPath(win) + '#flights'
      menu.textContent = 'Return to menu'
      restart.onclick = () => restartFlight('', win)
      menu.onclick = (event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        restartFlight('#flights', win)
      }
      get('.ri-decisions').replaceChildren(restart, menu)
      restart.focus({ preventScroll: true })
    },
  }
}
