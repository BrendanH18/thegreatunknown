import { visualEntry } from '../ready-receiver/entry'
const view = visualEntry(() => import('../earth-display/main.mjs'))
export const checkDisplay = view.check
import { reserve } from '../landing-owner/index.ts'
/* global console,document,window,AbortController,setTimeout,clearTimeout */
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

export function enter(session, bits, backend) {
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
  status.textContent = 'Holding orbit · preparing the return view'
  const cancel = document.createElement('button')
  cancel.type = 'button'
  cancel.textContent = 'End trial'
  status.append(' ', cancel)
  const ticket = { bind, session, bits, source, first, backend, prep }
  opening = ticket
  const timer = setTimeout(() => retire('Return view timed out'), 25000)
  prep.signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
  function retire(message = 'Return interrupted') {
    if (opening !== ticket) return
    ticket.stopped = true
    opening = undefined
    prep.abort()
    session.dispose()
    status.textContent = message + ' · reload to start a new flight'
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
  // Import only the visual receiver. Contact remains cold until Land.
  try {
    if (opening !== ticket || document.hidden) return retire()
    view.start()
  } catch (error) {
    console.info('Return opening failed', String(error))
    if (opening === ticket) retire('Return view unavailable')
    else if (!ticket.stopped) {
      session.dispose()
      status.textContent = 'Return view unavailable · reload to start a new flight'
      document.body.replaceChildren(status)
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
  for (const el of document.querySelectorAll('link[rel=stylesheet],style')) el.remove()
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
    loadCoast: session.loadCoast,
    readStars: session.readStars,
    bind: ticket.bind,
    source,
    guide,
    backend,
    bits,
    first,
    dispose: session.dispose,
  }
}
