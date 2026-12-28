import type { GuestChoice } from './cloud/account'
import {
  launchQuery,
  pendingQuery,
  readLaunch,
  readPendingLaunch,
  type FlightStart,
} from './core/flightStart'
import { parseSpot, spotKeys } from './core/spot'

declare const __BUILD_SHA__: string

const query = new URLSearchParams(location.search)
const startup = document.querySelector<HTMLElement>('#startup')!
const status = document.querySelector<HTMLElement>('#status')!
const retry = document.querySelector<HTMLButtonElement>('#retry')!
// Never wait on diagnostics to start a flight. Only configured play pages
// receive the meta tag, and an unavailable SDK must leave Retry usable.
const dsn = document.querySelector<HTMLMetaElement>('meta[name="flight-errors"]')?.content
const reporting = dsn
  ? import('./cloud/crash')
      .then(({ startReporting }) => startReporting(dsn, __BUILD_SHA__))
      .catch(() => undefined)
  : undefined
let opening: FlightStart | undefined
let guestChoice: GuestChoice | undefined
let rejected = false
let launched = false
// A slow start can still finish on its own. Only a terminal failure
// exposes #retry, which the startup and release probes also rely on.
retry.addEventListener('click', retryFlight)
document.querySelector<HTMLButtonElement>('#retry-loading')!.addEventListener('click', retryFlight)

function retryFlight() {
  // Retry a failed cold boot in the requested mode. A live flight already
  // has either its launch request or the normal save lookup on refresh.
  if (!launched && (guestChoice || opening)) {
    const url = new URL(location.href)
    const entry = { ...history.state }
    if (guestChoice) entry.guestRetry = guestChoice
    else if (opening && !entry.pendingStart)
      launchQuery(opening).forEach((value, key) => url.searchParams.set(key, value))
    // Launch cleanup removed the invalid location. Keep its preview status
    // for this retry without putting those parameters back into the link.
    if (rejected) entry.rejectedRetry = true
    history.replaceState(entry, '', url)
  }
  location.reload()
}

function failed(reason: unknown) {
  console.warn('Flight startup failed', reason)
  void reporting?.then((capture) => capture?.(reason)).catch(() => undefined)
  startup.hidden = false
  retry.hidden = false
  let message =
    'Flight interrupted. Check the connection and enable WebGPU or WebGL2. Restart to return to orbit.'
  if (reason instanceof Error) {
    if (reason.name === 'HDRTargetUnsupportedError')
      message =
        'This device cannot render high dynamic range colour. Try WebGPU or WebGL2 with 16-bit float colour support.'
    else if (reason.message === 'Texture size below the available Earth maps')
      message = 'Earth needs a device that supports textures at least 4096 pixels wide.'
    else if (reason.message === 'Earth textures unavailable')
      message = 'Earth imagery could not load. Check your connection and restart flight.'
    else if (reason.message === 'Simulation stopped')
      message = 'The flight simulation stopped. Restart to check for a saved flight.'
  }
  status.textContent = message
  retry.focus({ preventScroll: true })
}

if (location.pathname === '/account') {
  void import('./cloud/account').then(({ showAccount }) => showAccount()).catch(failed)
} else if (location.search === '?sound=check') {
  document.body.replaceChildren(startup)
  status.textContent = 'Loading sound check…'
  void import('./audio/ownerCheck')
    .then(({ openCheck }) => openCheck(__BUILD_SHA__))
    .catch(() => {
      status.textContent = 'Sound check unavailable. Check your connection and try again.'
      retry.textContent = 'Retry sound check'
      retry.hidden = false
    })
} else if (query.has('graphics')) {
  void import('./flight/graphics').catch(failed)
} else {
  void launch().catch(failed)
}

async function launch() {
  const { guestRetry, rejectedRetry, earthRestart, pendingStart, ...entry } = history.state ?? {}
  // Parse before consuming mode or intro so mixed links never become valid.
  const freshOrbit = earthRestart === true && location.hash === '#fresh-orbit'
  // A copied fragment is not confirmation to replace this browser's flight.
  if (!freshOrbit && location.hash === '#fresh-orbit')
    history.replaceState(history.state, '', location.pathname + location.search)
  let spot = parseSpot(location.pathname, location.search)
  // Remember rejected previews before launch cleanup removes the location
  // keys. Pausing the fallback orbit must leave the last flight untouched.
  rejected =
    location.pathname === '/play' &&
    !freshOrbit &&
    !spot &&
    (rejectedRetry === true || spotKeys.some((key) => query.has(key)))
  if (freshOrbit && spot) {
    // Start fresh leaves the shared location. A valid spot owns the whole
    // query, so unrelated options and root entry points are never removed.
    history.replaceState(history.state, '', '/play' + location.hash)
    spot = undefined
  }
  const resume =
    location.pathname === '/play' &&
    !freshOrbit &&
    !['selftest', 'intro', 'mode', ...spotKeys].some((key) => query.has(key))
  let cleanUrl: string | undefined
  if (freshOrbit && location.pathname === '/play') {
    // Consume the one-use confirmation below. Until the new orbit saves,
    // a reload requests Earth again without authorising a replacement.
    // The old flight can queue an exit write after Restart. Its receipt
    // belongs to that flight, even when both use the Earth slot.
    delete entry.startCommit
    opening = { mode: 'sol', seed: 1 }
  } else if (resume && typeof pendingStart === 'string' && !rejected && !guestRetry) {
    // This tab has an unanswered choice or a start with no verified save.
    // A copied /play link still resumes the recipient's own latest save.
    opening = readPendingLaunch(new URLSearchParams(pendingStart))
  } else if (resume && !history.state?.flightStarted) {
    // A bookmark, an installed app and a guest launch deserve the same
    // introduction. Keep ordinary resume (including cloud recovery) intact.
    const { briefGuest } = await import('./cloud/account')
    guestChoice = await briefGuest('sol', guestRetry)
  } else if (
    location.pathname === '/play' &&
    !query.has('selftest') &&
    (query.has('mode') || query.has('intro'))
  ) {
    opening = readLaunch(query)
    if (query.get('intro') === '1') {
      const { briefGuest } = await import('./cloud/account')
      guestChoice = await briefGuest(opening.mode)
    }
    if (opening.mode === 'unknown') query.delete('galaxy')
    // Removing only the launch keys could turn a rejected mixed URL into
    // a valid location on reload. Keep unrelated options and the fragment.
    for (const key of ['mode', 'intro', ...spotKeys]) query.delete(key)
    cleanUrl = '/play' + (query.size ? '?' + query : '') + location.hash
  }
  const selected: FlightStart | undefined =
    guestChoice === 'tutorial' ? { mode: 'sol', seed: 1 } : (guestChoice ?? opening)
  // The briefing can change the mode and seed supplied by a link. Keep
  // only the resulting request. An occupied slot must ask again on reload.
  if (selected && !rejected) entry.pendingStart = pendingQuery(selected).toString()
  if (
    cleanUrl ||
    guestRetry !== undefined ||
    rejectedRetry !== undefined ||
    earthRestart !== undefined ||
    pendingStart !== entry.pendingStart
  )
    history.replaceState(entry, '', cleanUrl)
  document.body.classList.add('flying')
  document.documentElement.dataset.build = __BUILD_SHA__
  const { start } = await import('./flight/boot')
  await start(
    __BUILD_SHA__,
    query.has('selftest'),
    failed,
    selected ?? { mode: 'sol', seed: 1 },
    rejected ? { rejected: true } : spot,
    freshOrbit ? 'confirmed' : resume && !selected ? 'resume' : 'requested',
  )
  launched = document.body.dataset.flight === 'active'
  // Refreshing a live flight keeps the in-flight lesson invitation, even
  // before the first autosave. This flag belongs only to this history entry.
  if (launched && location.pathname === '/play' && !history.state?.flightStarted)
    history.replaceState({ ...history.state, flightStarted: true }, '')
}
