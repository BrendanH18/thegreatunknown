import { height, phase, vertical } from '../pilot-release/mission'

// A temporary instrument strip for the private pilot. Keep the ship and sky
// in the scene. The optional trace is never a source of decisions.
const titles = {
  brake: 'Entry window · brake now',
  approach: 'Final approach · take guidance',
  offer: 'Approach stable · decide descent',
  checkpoint: 'Hover established · lower or climb',
  gate: '16 m hold · land or climb',
  loading: 'Holding position · preparing landing',
  descent: 'Descending to the surface',
  settling: 'Engines off · checking support',
  supported: 'Supported · ready for departure',
  departing: 'Powered departure',
  choice: 'Clear of pads · choose one second',
  arming: 'Holding · preparing flight',
  released: 'Ready · one second of flight',
  ascent: 'Climbing',
  coast: 'Coasting',
  stopped: 'Flight stopped · last accepted position',
  finished: 'One second complete · holding',
  ready: 'Earth return',
  paused: 'Flight paused',
}
const labels = {
  begin: 'Begin return',
  lower: 'Lower to gate',
  land: 'Land',
  depart: 'Depart',
  reverse: 'View',
  close: 'End trial',
}
export function instruments(root) {
  const get = (s) => root.querySelector(s)
  const bar = get('.ri-actions')
  const trace = get('pre')
  const tag = get('#study')
  let layout, record
  function details() {
    if (!trace.hidden) trace.textContent = JSON.stringify(record, null, 2)
  }
  function buttons(list) {
    if (layout === list.join(' ')) return
    layout = list.join(' ')
    const keep = root.ownerDocument.activeElement
    const previous = [...bar.children]
    for (const name of list) {
      // An interrupt remains actionable across draws. A new permission
      // receives its own node, invalidating held presses on older views.
      const reuse = previous.find((b) => b.dataset.command === name)
      if (reuse && (name === 'pause' || name === 'abort')) continue
      const b = root.ownerDocument.createElement('button')
      b.type = 'button'
      b.dataset.command = name
      b.textContent = labels[name] ?? name[0].toUpperCase() + name.slice(1)
      if (name === 'reverse') b.setAttribute('aria-label', 'Switch chase view')
      bar.append(b)
    }
    for (const b of previous) {
      const name = b.dataset.command
      if ((name === 'pause' || name === 'abort') && list.includes(name)) continue
      if (keep === b) get('section').focus({ preventScroll: true })
      b.remove()
    }
  }
  return {
    label(backend, rehearsal, setting) {
      const mode = setting === '2000' ? '2 mm trial' : 'Stock contact'
      tag.textContent = ['Earth', backend, mode, rehearsal && 'Accelerated']
        .filter(Boolean)
        .join(' · ')
    },
    buttons,
    show(page, report) {
      const s = page.picture
      const status = phase(page)
      const heading = s.reason
        ? 'Landing refused · ' + s.reason
        : titles[status] || s.notice || status
      if (get('h1').textContent !== heading) get('h1').textContent = heading
      get('#reading').textContent = [
        height(s.clearance, s.padGap ?? s.contact?.stats.padClearance),
        vertical(s.up),
        Math.round(s.temperature) + ' K',
        Math.round(s.fuel) + ' kg',
      ].join(' · ')
      record = { ...report, tick: s.tick, phase: s.phase }
      details()
    },
    toggle() {
      trace.hidden = !trace.hidden
      details()
    },
    finish(error) {
      buttons([])
      root.dataset.stage = error ? 'error' : 'closed'
      get('h1').textContent = 'Earth return'
      get('#reading').textContent = 'Reload to start a new flight'
      get('output').textContent = error?.message ?? 'Flight ended'
      trace.hidden = true
    },
  }
}
