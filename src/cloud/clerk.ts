import { clerkOrigin, clerkUser, playerSelection } from '../core/cloudProtocol'
import { launchQuery, pendingQuery, readLaunch, readPendingLaunch } from '../core/flightStart'

interface FormOptions {
  routing: 'hash'
  initialValues: { emailAddress?: string }
  forceRedirectUrl: string
}

export interface Clerk {
  user?: { id: string; primaryEmailAddress?: { emailAddress: string } | null } | null
  session?: { id: string; getToken(): Promise<string | null> } | null
  load(options: object): Promise<void>
  mountSignIn(
    root: HTMLElement,
    options: FormOptions & { signUpUrl: string; signUpForceRedirectUrl: string },
  ): void
  mountSignUp(
    root: HTMLElement,
    options: FormOptions & { signInUrl: string; signInForceRedirectUrl: string },
  ): void
  unmountSignIn(root: HTMLElement): void
  unmountSignUp(root: HTMLElement): void
  mountUserProfile(root: HTMLElement, options: object): void
  addListener?(listener: (resources: { user?: { id: string } | null }) => void): () => void
  signOut(options: { redirectUrl: string }): Promise<void>
}

export class SessionChanged extends Error {}

export const firstFlightUrl = '/account?welcome=1'

// History can carry a custom seed for any slot. Sign-in keeps the selected
// slot, but only a distant start can include a seed in its public URL.
export function accountLinks(pending: unknown, source: 'url' | 'history' = 'url') {
  let request = new URLSearchParams()
  if (typeof pending === 'string' && pending) {
    const choice = readPendingLaunch(new URLSearchParams(pending))
    const canonical = source === 'history' ? pendingQuery : launchQuery
    if (canonical(choice).toString() === pending) request = launchQuery(choice)
  }
  const start = request.toString()
  return {
    signInUrl: start ? '/account?' + start : '/account',
    signUpUrl: start ? '/account?signup&' + start : '/account?signup',
    welcomeUrl: start ? firstFlightUrl + '&' + start : firstFlightUrl,
    briefing: readLaunch(request),
    playUrl: start ? '/play?' + start : '/play',
  }
}

export function configuration() {
  const key = document.querySelector<HTMLMetaElement>('meta[name="flight-account"]')?.content
  if (!key) return
  const origin = clerkOrigin(key)
  return { key, origin, selection: playerSelection(origin) }
}

export type AccountConfig = NonNullable<ReturnType<typeof configuration>>

// A local selection chooses a device archive only. No token or email is
// persisted by the game, and server access always requires a fresh session.
export function selectedPlayer(config: AccountConfig) {
  try {
    const value = localStorage.getItem(config.selection)
    return value && clerkUser.test(value) ? value : undefined
  } catch {
    return undefined
  }
}

export function playAsGuest(config: AccountConfig, offerBriefing = false) {
  // A fresh guest can still fly with storage disabled. If a selection is
  // readable, clearing it must succeed before switching archives.
  if (selectedPlayer(config)) localStorage.removeItem(config.selection)
  // Replacing /play with itself can keep the pilot's history entry. Let
  // the guest's own saves and lesson choice decide whether to brief them.
  if (history.state?.flightStarted || history.state?.pendingStart || history.state?.startCommit) {
    const entry = { ...history.state, flightStarted: false }
    delete entry.pendingStart
    delete entry.startCommit
    history.replaceState(entry, '')
  }
  location.replace(offerBriefing ? '/play?intro=1' : '/play')
}

export async function signOut(config: AccountConfig, clerk: Clerk, expectedUser: string) {
  // The profile shows Clerk's current user. A previous pilot may still
  // own the local archive selection until this user enables cloud saves.
  if (clerk.user?.id !== expectedUser) throw new SessionChanged()
  const previous = selectedPlayer(config)
  localStorage.removeItem(config.selection)
  try {
    await clerk.signOut({ redirectUrl: '/' })
  } catch (error) {
    if (previous === expectedUser && !selectedPlayer(config) && clerk.user?.id === expectedUser)
      localStorage.setItem(config.selection, previous)
    throw error
  }
  location.replace('/')
}

let loading: Promise<Clerk> | undefined

function script(url: string, key?: string) {
  return new Promise<void>((resolve, reject) => {
    const tag = document.createElement('script')
    tag.crossOrigin = 'anonymous'
    if (key) tag.dataset.clerkPublishableKey = key
    tag.onload = () => resolve()
    tag.onerror = () => {
      tag.remove()
      reject(new Error('Account service unavailable'))
    }
    tag.src = url
    document.head.append(tag)
  })
}

// Use Clerk's browser entrypoints only after explicit opt-in. Keep sign-in,
// social redirects and interactive verification outside the flight document.
export function connectClerk(config: AccountConfig, interactive?: ReturnType<typeof accountLinks>) {
  async function load() {
    const sdk = window as Window & { Clerk?: Clerk; __internal_ClerkUICtor?: unknown }
    if (interactive && !sdk.__internal_ClerkUICtor)
      await script(config.origin + '/npm/@clerk/ui@1/dist/ui.browser.js')
    if (!sdk.Clerk)
      await script(config.origin + '/npm/@clerk/clerk-js@6/dist/clerk.browser.js', config.key)
    const clerk = sdk.Clerk
    if (!clerk) throw new Error('Missing account service')
    await clerk.load({
      telemetry: { disabled: true },
      ...(interactive && {
        ui: { ClerkUI: sdk.__internal_ClerkUICtor },
        appearance: {
          variables: {
            colorPrimary: '#ffc477',
            colorPrimaryForeground: '#081422',
            colorForeground: '#f4f9ff',
            colorMutedForeground: '#c0d6ea',
            colorBackground: '#0e1c2c',
            colorInput: '#14283e',
            colorInputForeground: '#f4f9ff',
            colorNeutral: '#c0d6ea',
            borderRadius: '0.55rem',
            fontFamily: 'inherit',
          },
          elements: {
            socialButtonsBlockButton: { minHeight: '44px' },
            socialButtonsBlockButtonText: { color: '#e2f1fe' },
            formButtonPrimary: { minHeight: '44px' },
            formFieldInput: { minHeight: '44px', fontSize: '16px' },
          },
        },
        signInUrl: interactive.signInUrl,
        signUpUrl: interactive.signUpUrl,
        signInForceRedirectUrl: interactive.signInUrl,
        signUpForceRedirectUrl: interactive.welcomeUrl,
        afterSignOutUrl: '/',
      }),
    })
    return clerk
  }
  return (loading ??= load().catch((error: unknown) => {
    loading = undefined
    throw error
  }))
}

export function playerSession(config: AccountConfig, owner: string) {
  const current = () => selectedPlayer(config) === owner
  let verified: Clerk | undefined
  return {
    owner,
    current,
    email: () =>
      current() && verified?.user?.id === owner
        ? verified.user.primaryEmailAddress?.emailAddress
        : undefined,
    async signOut(signal: AbortSignal) {
      const clerk = await connectClerk(config)
      signal.throwIfAborted()
      if (!current()) throw new SessionChanged()
      // An expired session has nothing left to revoke. Forget only this
      // browser's selection, leaving its account archive separate from guests.
      if (!clerk.session && (!clerk.user || clerk.user.id === owner)) {
        localStorage.removeItem(config.selection)
        location.replace('/')
        return
      }
      await signOut(config, clerk, owner)
    },
    async token() {
      if (!current()) throw new SessionChanged()
      const clerk = await connectClerk(config)
      const session = clerk.session
      if (!session || clerk.user?.id !== owner) throw new SessionChanged()
      const token = await session.getToken()
      if (
        !token ||
        !current() ||
        !clerk.session ||
        clerk.session.id !== session.id ||
        clerk.user?.id !== owner
      )
        throw new SessionChanged()
      verified = clerk
      return token
    },
  }
}

export type PlayerSession = ReturnType<typeof playerSession>
