import type { GuestChoice } from './cloud/account'
import type { Mode } from './core/contracts'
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
let openingMode: Mode | undefined
let guestChoice: GuestChoice | undefined
let launched = false
retry.addEventListener('click', () => {
  // Retry a failed cold boot in the requested mode. Once a flight has
  // started, a graphics interruption follows the ordinary resume path.
  if (!launched && guestChoice) {
    // Carry only the pilot's explicit choice across this one restart,
    // including when local and session storage are both disabled.
    history.replaceState({ ...history.state, guestRetry: guestChoice }, '')
    location.reload()
  } else if (!launched && openingMode) {
    const url = new URL(location.href)
    url.searchParams.set('mode', openingMode)
    location.replace(url)
  } else location.reload()
})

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
  // Parse before consuming mode or intro so mixed links never become valid.
  const freshOrbit = location.hash === '#fresh-orbit'
  let spot = parseSpot(location.pathname, location.search)
  // Remember rejected previews before launch cleanup removes the location
  // keys. Pausing the fallback orbit must leave the last flight untouched.
  const rejected =
    location.pathname === '/play' && !freshOrbit && !spot && spotKeys.some((key) => query.has(key))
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
  if (resume && !history.state?.flightStarted) {
    // A bookmark, an installed app and a guest launch deserve the same
    // introduction. Keep ordinary resume (including cloud recovery) intact.
    const { briefGuest } = await import('./cloud/account')
    const { guestRetry, ...entry } = history.state ?? {}
    if (guestRetry !== undefined) history.replaceState(entry, '')
    guestChoice = await briefGuest('sol', guestRetry)
  } else if (
    location.pathname === '/play' &&
    !query.has('selftest') &&
    (query.has('mode') || query.has('intro'))
  ) {
    const modes = query.getAll('mode')
    const mode = modes.length === 1 ? modes[0] : undefined
    openingMode = mode === 'unknown' || mode === 'sandbox' ? mode : 'sol'
    if (query.get('intro') === '1') {
      const { briefGuest } = await import('./cloud/account')
      guestChoice = await briefGuest(openingMode)
    }
    // Removing only the launch keys could turn a rejected mixed URL into
    // a valid location on reload. Keep unrelated options and the fragment.
    for (const key of ['mode', 'intro', ...spotKeys]) query.delete(key)
    history.replaceState(
      history.state,
      '',
      '/play' + (query.size ? '?' + query : '') + location.hash,
    )
  }
  document.body.classList.add('flying')
  document.documentElement.dataset.build = __BUILD_SHA__
  const { start } = await import('./flight/boot')
  const mode = guestChoice === 'tutorial' ? 'sol' : (guestChoice ?? openingMode ?? 'sol')
  await start(
    __BUILD_SHA__,
    query.has('selftest'),
    failed,
    mode,
    rejected ? { rejected: true } : spot,
    resume && !guestChoice,
  )
  launched = document.body.dataset.flight === 'active'
  // Refreshing a live flight keeps the in-flight lesson invitation, even
  // before the first autosave. This flag belongs only to this history entry.
  if (launched && location.pathname === '/play' && !history.state?.flightStarted)
    history.replaceState({ ...history.state, flightStarted: true }, '')
}
