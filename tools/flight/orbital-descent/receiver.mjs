import { visualEntry } from '../ready-receiver/entry'
import { recovery } from '../orbit-transfer/recovery'
let flightStyles
const view = visualEntry(async () => {
  // Vite may install the destination's styles before resolving this import.
  flightStyles = document.head.querySelectorAll('link[rel=stylesheet],style')
  // Validate the release library while a failed fetch can still leave the
  // player in orbit. The pilot uses the same URL and only starts Rapier on Land.
  const { url, setting } = __CONTACT__
  const [display, library] = await Promise.all([
    import('../earth-display/main.mjs'),
    import(/* @vite-ignore */ url),
  ])
  if (library.contactSetting !== setting || typeof library.openEarthSequence !== 'function')
    throw Error('Invalid landing library')
  return display
})
export const checkDisplay = view.check
export const displayFailed = view.failed
import { reserve } from '../landing-owner/index.ts'
/* global __CONTACT__,console,document,window,AbortController,setTimeout,clearTimeout */
const matched = new WeakMap()
let opening
// The controller already acquired this exact guide. Its underlying source
// stays inaccessible outside the paired receiver and its one mission.
export function pair(source, session) {
  if (!source || source.owner !== session.owner || source.done || matched.has(session))
    throw Error('Invalid owner pair')
  matched.set(session, { source, bind: reserve(session) })
  return session
}

export function enter(session, bits, backend, { quality, scale, reducedMotion }) {
  const { source, bind } = matched.get(session) ?? {}
  matched.delete(session)
  if (
    !source ||
    source.done ||
    source.owner !== session.owner ||
    opening ||
    document.hidden ||
    bits.length !== 4194304 ||
    !['gl', 'gpu'].includes(backend)
  ) {
    session.dispose()
    throw Error('Unavailable orbit receiver')
  }
  const first = session.guide.sample()
  const prep = new AbortController()
  const listening = { signal: prep.signal }
  const status = document.createElement('p')
  status.id = 'return-ended'
  status.setAttribute('role', 'status')
  status.textContent = 'Earth Return · Opening the descent view…'
  const cancel = document.createElement('button')
  cancel.type = 'button'
  cancel.textContent = 'Cancel entry'
  status.append(' ', cancel)
  const ticket = {
    bind,
    session,
    bits,
    source,
    first,
    backend,
    prep,
    quality,
    scale,
    reducedMotion,
  }
  opening = ticket
  const timer = setTimeout(() => retire('Return view timed out'), 25000)
  prep.signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
  function retire(message = 'Return interrupted') {
    if (opening !== ticket) return
    ticket.stopped = true
    opening = undefined
    prep.abort()
    session.dispose()
    recovery(message)
  }
  window.addEventListener('pagehide', () => retire(), listening)
  document.addEventListener('visibilitychange', () => retire(), listening)
  cancel.addEventListener('click', () => retire('Flight ended'), listening)
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') retire('Flight ended')
    },
    listening,
  )
  document.body.replaceChildren(status)
  status.tabIndex = -1
  status.focus({ preventScroll: true })
  // Both modules are ready. Only the display is activated here.
  try {
    if (opening !== ticket || document.hidden) return retire()
    view.start()
  } catch (error) {
    console.info('Return opening failed', String(error))
    if (opening === ticket) retire('Return view unavailable')
    else if (!ticket.stopped) {
      session.dispose()
      recovery('Return view unavailable')
    }
  }
}

export function receive(shell, sheet) {
  const ticket = opening
  if (!ticket || document.hidden) throw Error('Expired display')
  const { session, source, first, backend, bits } = ticket
  if (
    session.guide.sample() !== first ||
    source.done ||
    session.owner !== source.owner ||
    first.phase !== 'ready'
  )
    throw Error('Changed opening')
  const template = document.createElement('template')
  template.innerHTML = shell
  const root = template.content.querySelector('main')
  if (!root || template.content.children.length !== 1) throw Error('Invalid return shell')
  for (const el of flightStyles) el.remove()
  flightStyles = undefined
  const style = document.createElement('style')
  style.textContent = sheet
  document.head.append(style)
  document.body.replaceChildren(root)
  if (opening !== ticket || document.hidden) throw Error('Interrupted opening')
  ticket.prep.abort()
  opening = undefined
  let claimed = false
  function guide(candidate) {
    if (claimed || candidate !== source || session.guide.sample() !== first)
      throw Error('Used return receiver')
    claimed = true
    return session.guide
  }
  return {
    quality: ticket.quality,
    scale: ticket.scale,
    reducedMotion: ticket.reducedMotion,
    mapWidth: session.mapWidth,
    loadCoast: session.loadCoast,
    readStars: session.readStars,
    loadMaps: session.loadMaps,
    bind: ticket.bind,
    source,
    guide,
    backend,
    bits,
    first,
    dispose: session.dispose,
  }
}
