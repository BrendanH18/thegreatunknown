import type { Mode } from '../core/contracts'
import styles from './briefing.css?inline'

type Button = (text: string, action: () => void | Promise<void>) => HTMLButtonElement

// Transferring guest flights is independent of choosing the tutorial.
export function showBriefing(
  main: HTMLElement,
  button: Button,
  fly: (guided: boolean) => void | Promise<void>,
  entry:
    | Mode
    | {
        pilot: string
        transfer: (ready: () => void) => Promise<void>
        guest: () => void
        leave: () => Promise<void>
      },
) {
  const account = typeof entry === 'string' ? undefined : entry
  const mode = typeof entry === 'string' ? entry : 'sol'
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
  scene.innerHTML =
    mode === 'unknown'
      ? `<img src="/home-unknown.jpg" alt="" width="1440" height="1000">
       <figcaption>The Great Unknown <span>Your first system</span></figcaption>`
      : `<img src="/home-earth.jpg" alt="" width="2080" height="1300">
       <figcaption>${mode === 'sandbox' ? 'Sandbox' : 'Sol Campaign'} <span>Earth orbit · 400 km</span></figcaption>`
  main.prepend(scene)
  const body = document.createElement('div')
  body.className = 'instructions'
  title.after(body)
  title.tabIndex = -1
  actions.replaceChildren()
  note.textContent = ''
  step.textContent = mode === 'sol' ? 'First flight · Sol Campaign' : 'First flight'
  if (mode === 'sol') {
    main.classList.add('lesson-choice')
    title.textContent = account ? 'Welcome aboard' : 'Your first orbit'
    body.innerHTML = `<p>You’re 400 km above Earth. Learn to raise your orbit. Skip or replay anytime.</p>
      <ol>
        <li><strong>Survey Earth</strong>Scan the planet and collect dust for upgrades.</li>
        <li><strong>Plan a burn</strong>Preview a short push from your engines.</li>
        <li><strong>Fly the plan</strong>Measure how much higher you’ll fly.</li>
      </ol>`
    const guided = button('Start tutorial', () => fly(true))
    guided.className = 'primary'
    const solo = button('Fly on my own', () => fly(false))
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
          // The ordinary /play launch now has a flight it can resume.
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
  } else {
    const name = mode === 'unknown' ? 'The Great Unknown' : 'Sandbox'
    title.textContent = name
    body.innerHTML =
      mode === 'unknown'
        ? `<p>Start in a distant star system. Scan worlds for data and collect orbital dust to unlock the jump drive.</p>`
        : `<p>Start above Earth with all upgrades and free repairs. Flying still uses fuel. To start at another world, open <strong>Flights → New &amp; saved flights → New flight</strong> and choose a Sandbox orbit.</p>`
    button('Launch ' + name, () => fly(false)).className = 'primary'
    button('Learn the controls in Sol Campaign', () => fly(true))
  }
  document.title =
    mode === 'unknown' ? title.textContent : title.textContent + ' · The Great Unknown'
  title.focus({ preventScroll: true })
  main.scrollIntoView({ block: 'start' })
}
