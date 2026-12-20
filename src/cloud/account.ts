import { clerkUser } from '../core/cloudProtocol'
import {
  configuration,
  connectClerk,
  playAsGuest,
  selectedPlayer,
  SessionChanged,
  signOut,
} from './clerk'
import styles from './account.css?inline'

export async function showAccount() {
  const loaded = configuration()
  if (!loaded) return location.replace('/')
  const config = loaded
  document.title = 'Pilot account · The Great Unknown'
  document.body.className = 'accounts'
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
    <footer>Guest saves stay on this device. You can copy a flight after signing in.
      <nav aria-label="Game information">
        <a href="/about.html" target="_blank" rel="noopener noreferrer">About the game</a>
        <a href="/privacy.html" target="_blank" rel="noopener noreferrer">Privacy policy</a>
      </nav>
    </footer>`
  document.body.replaceChildren(main)
  const note = main.querySelector('p')!
  // Clerk manages the mount node's class list. Keep sizing and centering
  // on a wrapper that survives the SDK replacing those classes.
  const panel = main.querySelector<HTMLElement>('.identity > div')!
  const actions = main.querySelector<HTMLElement>('.options')!
  function button(text: string, action: () => void | Promise<void>) {
    const control = document.createElement('button')
    control.textContent = text
    control.onclick = async () => {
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
      }
    }
    actions.append(control)
    return control
  }
  const guest = () => playAsGuest(config)
  button(selectedPlayer(config) ? 'Switch to guest' : 'Play as guest', guest)
  const timer = window.setTimeout(() => {
    note.textContent = 'Still connecting. You can return to the game at any time.'
  }, 10000)
  try {
    const clerk = await connectClerk(config, true)
    const user = clerk.user
    if (!user || !clerk.session) {
      note.textContent = 'Sign in to save flights across devices.'
      clerk.mountSignIn(panel, {
        routing: 'hash',
        withSignUp: true,
        forceRedirectUrl: '/account',
        signUpForceRedirectUrl: '/account',
      })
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
    actions.replaceChildren()
    note.textContent =
      'Signed in as ' +
      (user.primaryEmailAddress?.emailAddress ?? 'pilot ' + user.id.slice(-6)) +
      '. When enabled, cloud saves include your ship, progress and discovery names. Local copies stay on this device.'
    button('Use cloud saves', async () => {
      if (!(await clerk.session?.getToken()) || clerk.user?.id !== user.id)
        throw new Error('Session expired')
      localStorage.setItem(config.selection, user.id)
      location.replace('/play')
    }).className = 'primary'
    const manage = () => {
      if (!panel.childElementCount) clerk.mountUserProfile(panel, { routing: 'hash' })
      main.querySelector<HTMLElement>('.account-help')!.hidden = false
      panel.scrollIntoView({ block: 'start' })
    }
    button('Manage account', manage)
    button('Switch to guest', guest)
    button('Sign out', () => signOut(config, clerk, user.id))
    if (new URLSearchParams(location.search).has('manage')) manage()
  } catch {
    note.textContent = 'Sign-in is unavailable. Check your connection or keep playing locally.'
    button('Retry sign-in', () => location.reload())
  } finally {
    clearTimeout(timer)
  }
}
