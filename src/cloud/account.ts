import { clerkUser, isMode } from '../core/cloudProtocol'
import type { Mode } from '../core/contracts'
import { launchQuery, type FlightStart } from '../core/flightStart'
import { hasGuestFlight } from '../game/archiveStorage'
import { firstOrbit, guestOrbit } from '../game/firstOrbit'
import {
  accountLinks,
  type Clerk,
  configuration,
  connectClerk,
  firstFlightUrl,
  playAsGuest,
  selectedPlayer,
  SessionChanged,
  signOut,
} from './clerk'
import styles from './account.css?inline'

function entryPage() {
  const previousTitle = document.title
  const flight = Array.from(document.body.childNodes)
  document.body.classList.add('accounts')
  const style = document.createElement('style')
  style.textContent = styles
  document.head.append(style)
  const main = document.createElement('main')
  main.innerHTML = `
    <a href="/" class="home"><span aria-hidden="true">←</span> Back to home</a>
    <div class="orbit" aria-hidden="true"></div>
    <small>The Great Unknown</small>
    <h1>Pilot account</h1>
    <p role="status">Connecting to Clerk…</p>
    <div class="options"></div>
    <div class="identity"><div></div></div>
    <p class="account-help" hidden>To delete your account, choose Security, then Delete account. This also removes your cloud saves. Local copies stay in this browser.</p>
    <footer>Transfer copies guest flights and their backups to your account. The originals stay in this browser.
      <nav aria-label="Game information">
        <a href="/" target="_blank" rel="noopener noreferrer">About the game</a>
        <a href="/privacy.html" target="_blank" rel="noopener noreferrer">Privacy policy</a>
      </nav>
    </footer>`
  document.body.replaceChildren(main)
  const note = main.querySelector('p')!
  // Clerk manages the mount node's class list. Keep sizing and centering
  // on a wrapper that survives the SDK replacing those classes.
  const panel = main.querySelector<HTMLElement>('.identity > div')!
  const actions = main.querySelector<HTMLElement>('.options')!
  let busy = false
  function button(text: string, action: () => void | Promise<void>) {
    const control = document.createElement('button')
    control.textContent = text
    control.onclick = async () => {
      if (busy) return
      busy = true
      control.disabled = true
      try {
        await action()
      } catch (error) {
        note.textContent =
          error instanceof SessionChanged
            ? 'Your sign-in changed. Reload this page to manage the current account.'
            : 'Could not finish. Check your connection and allow storage for this site.'
      } finally {
        control.disabled = false
        busy = false
        if (control.classList.contains('transfer-browser')) control.focus()
      }
    }
    actions.append(control)
    return control
  }
  function close() {
    document.body.replaceChildren(...flight)
    document.body.classList.remove('accounts')
    document.title = previousTitle
    style.remove()
  }
  return { main, note, panel, actions, button, close }
}

// Only an explicit choice starts a new flight. An absent choice leaves
// the caller's normal save lookup or an explicit launch URL in charge.
export type GuestChoice = 'tutorial' | FlightStart

function retryChoice(value: unknown): GuestChoice | undefined {
  if (value === 'tutorial') return value
  if (typeof value === 'string' && isMode(value)) return { mode: value, seed: 1 }
  if (!value || typeof value !== 'object' || !('mode' in value) || !('seed' in value)) return
  const { mode, seed } = value
  if (
    mode === 'unknown' &&
    typeof seed === 'number' &&
    Number.isInteger(seed) &&
    seed >= 0 &&
    seed <= 0xffffffff
  )
    return { mode, seed }
  if ((mode === 'sol' || mode === 'sandbox') && seed === 1) return { mode, seed }
}

export async function briefGuest(mode: Mode, retry?: unknown): Promise<GuestChoice | undefined> {
  const config = configuration()
  const hasPilot = () => config && selectedPlayer(config)
  if (hasPilot()) return
  const choice = retryChoice(retry)
  if (choice) {
    guestOrbit.choose(choice === 'tutorial')
    return choice
  }
  if (guestOrbit.remembered() || (await hasGuestFlight())) return
  const { showBriefing } = await import('./briefing')
  if (hasPilot()) return
  const { main, button, close } = entryPage()
  try {
    return await new Promise<GuestChoice>((resolve) => {
      showBriefing(
        main,
        button,
        (flight) => {
          // A different tab may have selected a pilot during the briefing.
          if (hasPilot()) return location.replace('/')
          guestOrbit.choose(flight === 'tutorial')
          resolve(flight)
        },
        mode,
      )
    })
  } finally {
    close()
  }
}

function mountForms(
  clerk: Clerk,
  panel: HTMLElement,
  note: HTMLElement,
  { signInUrl, signUpUrl, welcomeUrl }: ReturnType<typeof accountLinks>,
) {
  const registering = () => new URLSearchParams(location.search).has('signup')
  let signup = registering()
  function mount(emailAddress?: string) {
    const initialValues = emailAddress ? { emailAddress } : {}
    if (signup) {
      note.textContent = 'Create an account to sync your flights automatically across devices.'
      clerk.mountSignUp(panel, {
        routing: 'hash',
        initialValues,
        signInUrl,
        forceRedirectUrl: welcomeUrl,
        signInForceRedirectUrl: signInUrl,
      })
    } else {
      note.textContent = 'Sign in to sync your flights automatically across devices.'
      clerk.mountSignIn(panel, {
        routing: 'hash',
        initialValues,
        signUpUrl,
        forceRedirectUrl: signInUrl,
        signUpForceRedirectUrl: welcomeUrl,
      })
    }
  }
  function changeForm() {
    const next = registering()
    if (next === signup) return
    // Pass only the email to the other form, never to storage or the URL.
    const email = panel.querySelector<HTMLInputElement>(
      'input[name="identifier"], input[name="emailAddress"]',
    )?.value
    if (signup) clerk.unmountSignUp(panel)
    else clerk.unmountSignIn(panel)
    signup = next
    mount(email)
  }
  mount()
  window.addEventListener('popstate', changeForm)
  // Only intercept the pilot's link click. A completed social sign-in can
  // redirect to the same URL before Clerk exposes the new session.
  panel.addEventListener(
    'click',
    (event) => {
      if (event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const link = event.target instanceof Element && event.target.closest('a')
      const other = signup ? signInUrl : signUpUrl
      if (!link || link.href !== location.origin + other || clerk.session) return
      event.preventDefault()
      event.stopPropagation()
      history.pushState(null, '', other)
      changeForm()
    },
    { capture: true },
  )
}

export async function showAccount() {
  const config = configuration()
  if (!config) return location.replace('/')
  document.title = 'Pilot account · The Great Unknown'
  const { main, note, panel, actions, button } = entryPage()
  const guest = async () => {
    const previous = selectedPlayer(config)
    const returning = await hasGuestFlight()
    if (selectedPlayer(config) !== previous) throw new SessionChanged()
    playAsGuest(config, !returning)
  }
  button(selectedPlayer(config) ? 'Switch to guest' : 'Play as guest', guest).className =
    'guest-link'
  const timer = window.setTimeout(() => {
    note.textContent = 'Still connecting. You can return to the game at any time.'
  }, 10000)
  try {
    const query = new URLSearchParams(location.search)
    const managing = query.has('manage')
    const welcome = query.get('welcome') === '1' && !managing
    query.delete('signup')
    if (welcome && query.getAll('welcome').length === 1) query.delete('welcome')
    const links = accountLinks(query.toString())
    const clerk = await connectClerk(config, links)
    const user = clerk.user
    if (!user || !clerk.session) {
      panel.parentElement!.after(actions)
      mountForms(clerk, panel, note, links)
      return
    }
    if (!clerkUser.test(user.id)) throw new Error('Invalid account')
    // Account deletion and sign-out from another tab can also originate
    // inside Clerk's profile. Never carry a stale selection into a new game.
    const unsubscribe = clerk.addListener?.(({ user: current }) => {
      if (current?.id === user.id) return
      if (selectedPlayer(config) === user.id) localStorage.removeItem(config.selection)
      location.replace('/')
    })
    if (unsubscribe) window.addEventListener('pagehide', unsubscribe, { once: true })
    const pilot = user.primaryEmailAddress?.emailAddress ?? 'pilot ' + user.id.slice(-6)
    const session = clerk.session
    const previous = selectedPlayer(config)
    const transfer = async (ready?: () => void) => {
      const { showTransfer } = await import('./transferDialog')
      await showTransfer({ config, clerk, session, owner: user.id, previous }, undefined, ready)
    }
    const fly = async (choice?: GuestChoice) => {
      const token = await session.getToken()
      if (
        !token ||
        !clerk.session ||
        clerk.session.id !== session.id ||
        clerk.user?.id !== user.id ||
        selectedPlayer(config) !== previous
      )
        throw new SessionChanged()
      localStorage.setItem(config.selection, user.id)
      if (choice !== undefined)
        firstOrbit(config.origin + '/' + user.id).choose(choice === 'tutorial')
      if (choice === 'tutorial') location.replace('/play?mode=sol')
      else if (choice) location.replace('/play?' + launchQuery(choice))
      // Continue after a transfer resumes the latest save, regardless of the briefing preset.
      else location.replace(welcome ? '/play' : links.playUrl)
    }
    if (welcome) {
      const { showBriefing } = await import('./briefing')
      if (clerk.user?.id !== user.id) throw new SessionChanged()
      showBriefing(main, button, fly, {
        pilot,
        start: links.briefing,
        transfer,
        resume: () => fly(),
        guest,
        leave: () => signOut(config, clerk, user.id),
      })
      return
    }
    actions.replaceChildren()
    note.textContent =
      'Signed in as ' +
      pilot +
      '. Flights save automatically in this browser. Your ship, progress and discovery names sync to the cloud across devices.'
    const launch = button('Continue to flight', () => fly())
    launch.className = 'primary'
    note.id = 'cloud-choice'
    launch.setAttribute('aria-describedby', note.id)
    button('Transfer browser flights', transfer).className = 'transfer-browser'
    const manage = (focus: boolean) => {
      if (!panel.childElementCount) clerk.mountUserProfile(panel, { routing: 'hash' })
      main.querySelector<HTMLElement>('.account-help')!.hidden = false
      if (focus) panel.scrollIntoView({ block: 'start' })
    }
    button('Manage account', () => manage(true))
    button('Switch to guest', guest)
    button('Sign out', () => signOut(config, clerk, user.id))
    if (managing) manage(false)
    else {
      const guide = document.createElement('a')
      guide.className = 'first-flight'
      guide.href = firstFlightUrl
      guide.textContent = 'First flight tutorial'
      actions.after(guide)
    }
  } catch {
    note.textContent = 'Sign-in is unavailable. Check your connection or keep playing locally.'
    button('Retry sign-in', () => location.reload())
  } finally {
    clearTimeout(timer)
  }
}
