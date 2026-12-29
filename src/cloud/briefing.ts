import type { Mode } from '../core/contracts'
import { type FlightStart, readSeed, rerollSeed } from '../core/flightStart'
import type { GuestChoice } from './account'
import styles from './briefing.css?inline'

type Button = (text: string, action: () => void | Promise<void>) => HTMLButtonElement

// Transferring guest flights is independent of choosing the tutorial.
export function showBriefing(
  main: HTMLElement,
  button: Button,
  fly: (choice: GuestChoice) => void | Promise<void>,
  entry:
    | Mode
    | {
        pilot: string
        start: FlightStart
        transfer: (ready: () => void) => Promise<void>
        resume: () => Promise<void>
        guest: () => void
        leave: () => Promise<void>
      },
) {
  const account = typeof entry === 'string' ? undefined : entry
  const style = document.createElement('style')
  style.textContent = styles
  main.prepend(style)
  main.classList.add('boarding')
  const title = main.querySelector('h1')!
  const step = main.querySelector('small')!
  const note = main.querySelector<HTMLElement>('[role=status]')!
  const actions = main.querySelector<HTMLElement>('.options')!
  const saving = document.createElement('p')
  saving.className = 'saving'
  saving.textContent = account
    ? 'Copy guest flights and backups to this account. The originals stay in this browser.'
    : 'Your flight saves automatically in this browser. Guest flights stay on this device.'
  actions.after(saving)
  const footer = main.querySelector('footer')!
  footer.replaceChildren(footer.querySelector('nav')!)
  const scene = document.createElement('figure')
  main.prepend(scene)
  const body = document.createElement('div')
  body.className = 'instructions'
  title.after(body)
  title.tabIndex = -1
  actions.replaceChildren()
  note.textContent = ''
  step.innerHTML = `<select aria-label="Flight mode">
    <option value="exploration">Exploration</option><option value="sandbox">Sandbox</option>
  </select>
  <select aria-label="Starting point">
    <option value="sol">Earth</option><option value="unknown">The Great Unknown</option>
  </select>`
  const mode = step.querySelector('select')!
  const start = step.querySelector<HTMLSelectElement>('select:last-child')!
  const initial = typeof entry === 'string' ? entry : entry.start.mode
  mode.value = initial === 'sandbox' ? 'sandbox' : 'exploration'
  start.value = initial === 'unknown' ? 'unknown' : 'sol'
  const instructions = document.createElement('div')
  const galaxy = document.createElement('div')
  galaxy.className = 'galaxy'
  galaxy.innerHTML = `<label>Seed <input inputmode="numeric" autocomplete="off" spellcheck="false"></label>
    <button type="button" aria-label="Reroll seed">Reroll</button>`
  const seed = galaxy.querySelector('input')!
  seed.value = String(account?.start.seed ?? 1)
  galaxy.querySelector('button')!.onclick = () => {
    seed.value = rerollSeed()
    validate()
    seed.focus()
  }
  seed.oninput = validate
  body.append(instructions, galaxy)

  function selection(): Mode {
    if (mode.value === 'sandbox') return 'sandbox'
    return start.value === 'unknown' ? 'unknown' : 'sol'
  }

  const guided = button('Start tutorial', () => fly('tutorial'))
  let transferred = false
  const solo = button('Fly on my own', () => {
    if (transferred && account) return account.resume()
    const selected = selection()
    const value = selected === 'unknown' ? readSeed(seed.value) : 1
    if (value !== undefined) return fly({ mode: selected, seed: value })
  })

  function validate() {
    const invalid = selection() === 'unknown' && readSeed(seed.value) === undefined
    seed.ariaInvalid = String(invalid)
    solo.disabled = invalid
    note.textContent = invalid ? 'Use 1–10 digits, from 0 to 4294967295.' : ''
  }

  function describe() {
    const selected = selection()
    const earth = selected === 'sol'
    const unknown = selected === 'unknown'
    start.hidden = selected === 'sandbox'
    galaxy.hidden = !unknown
    scene.innerHTML = unknown
      ? `<img src="/home-unknown.jpg" alt="" width="1440" height="1000">
         <figcaption>Exploration <span>Your first system</span></figcaption>`
      : `<img src="/home-earth.jpg" alt="" width="2080" height="1300">
         <figcaption>${earth ? 'Exploration' : 'Sandbox'} <span>Earth orbit · 400 km</span></figcaption>`
    main.classList.toggle('lesson-choice', earth)
    title.textContent = earth
      ? account
        ? 'Welcome aboard'
        : 'Your first orbit'
      : unknown
        ? 'The Great Unknown'
        : 'Sandbox'
    instructions.innerHTML = earth
      ? `<p>You’re 400 km above Earth. Learn to raise your orbit. Skip or replay anytime.</p>
         <ol>
           <li><strong>Survey Earth</strong>Scan the planet and collect dust for upgrades.</li>
           <li><strong>Plan a burn</strong>Preview a short push from your engines.</li>
           <li><strong>Fly the plan</strong>Measure how much higher you’ll fly.</li>
         </ol>`
      : unknown
        ? `<p>Begin above an uncharted world. Scan it and collect orbital dust to unlock your jump drive first. Reuse a seed for the same galaxy or reroll for a new one.</p>`
        : `<p>Start above Earth with all upgrades and free service. Flying still uses fuel. For another orbit, open <strong>Flights → New &amp; saved flights → New flight → Sandbox</strong>.</p>`
    guided.textContent = earth ? 'Start tutorial' : 'Learn the controls at Earth'
    solo.textContent = earth ? 'Fly on my own' : 'Launch ' + title.textContent
    guided.classList.toggle('primary', earth)
    solo.classList.toggle('primary', !earth)
    actions.prepend(...(earth ? [guided, solo] : [solo, guided]))
    document.title = unknown ? title.textContent : title.textContent + ' · The Great Unknown'
    validate()
  }
  mode.onchange = start.onchange = describe
  describe()

  if (account) {
    const pilot = document.createElement('p')
    pilot.className = 'pilot'
    pilot.textContent = 'Signed in as ' + account.pilot
    const sync = document.createElement('p')
    sync.id = 'cloud-choice'
    sync.textContent =
      'Cloud saves are ready. Flights save automatically here and sync across devices.'
    body.append(pilot, sync)
    for (const choice of [guided, solo]) choice.setAttribute('aria-describedby', sync.id)
    const access = document.createElement('div')
    access.className = 'account-access'
    access.innerHTML = '<a href="/account?manage">Manage account</a>'
    access.prepend(button('Play as guest', account.guest))
    access.append(button('Sign out', account.leave))
    const transfer = button('Transfer browser flights', () =>
      account.transfer(() => {
        // Only ordinary entry may choose the latest transferred flight.
        transferred = true
        mode.value = 'exploration'
        start.value = 'sol'
        describe()
        step.textContent = 'Flights transferred'
        solo.textContent = 'Continue playing'
        solo.className = 'primary'
        guided.classList.remove('primary')
        actions.prepend(solo)
        saving.textContent =
          'Choose Continue playing to resume. Your guest flights stay in this browser.'
      }),
    )
    transfer.className = 'transfer-browser'
    saving.id = 'guest-transfer-note'
    transfer.setAttribute('aria-describedby', saving.id)
    saving.after(access)
  }
  title.focus({ preventScroll: true })
  main.scrollIntoView({ block: 'start' })
}
