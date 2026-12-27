const style = `
  .return-gauges {
    container-type: inline-size;
    pointer-events: none;
    font: 600 14px/18px system-ui, sans-serif;
    font-variant-numeric: tabular-nums;
    color: #f5f7ee;
  }
  .return-gauges dl {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    margin: 0;
    background: #08131eee;
    border-radius: 6px;
    padding: 3px 0;
    row-gap: 4px;
    text-align: center;
    white-space: nowrap;
  }
  .return-gauges dt { font: 500 11px/14px system-ui, sans-serif; color: #b8cdd9 }
  .return-gauges dd { margin: 0; font: inherit }
  .return-gauges [data-alert] { color: #ffbe63 }
  .return-gauges [data-alert="danger"] { color: #ff807a }
  @container (min-width: 470px) {
    .return-gauges dl { grid-template-columns: repeat(6, minmax(0, 1fr)) }
  }
  @container (min-width: 940px) {
    .return-gauges dl { grid-template-columns: repeat(12, minmax(0, 1fr)) }
  }
  @container (max-width: 299px) {
    .return-gauges dl { grid-template-columns: repeat(3, minmax(0, 1fr)) }
  }
`

function rate(value) {
  const n = Math.abs(value)
  const text = n.toFixed(n < 9.995 ? 2 : n < 999.95 ? 1 : 0)
  return value < 0 && Number(text) ? '−' + text : text
}

function pressure(gauge, label, pa) {
  if (pa >= 1000) gauge(label + ' kPa', (pa / 1000).toFixed(1))
  else gauge(label + ' Pa', pa > 0 && pa < 0.05 ? '<0.1' : pa.toFixed(1))
}

// Use the published endpoint verbatim. In contact only the mesh receipt
// knows where the pads are. Radial AGL is measured at the centre of mass.
export function mountCockpit(host) {
  const doc = host.ownerDocument
  function element(parent, tag) {
    const child = doc.createElement(tag)
    parent.append(child)
    return child
  }
  const root = element(host, 'div')
  root.className = 'return-gauges'
  element(root, 'style').textContent = style
  const grid = element(root, 'dl')
  grid.setAttribute('aria-label', 'Earth flight instruments')
  function gauge(description) {
    const pair = element(grid, 'div')
    pair.title = description
    const name = element(pair, 'dt')
    const reading = element(pair, 'dd')
    return (label, text, warning = '') => {
      if (name.textContent !== label) name.textContent = label
      if (reading.textContent !== text) reading.textContent = text
      if (warning) {
        if (reading.dataset.alert !== warning) reading.dataset.alert = warning
      } else if (reading.hasAttribute('data-alert')) reading.removeAttribute('data-alert')
    }
  }
  const altitude = gauge('Altitude above Earth reference radius')
  const ground = gauge('Height above ground at ship centre or signed landing pad clearance')
  const speed = gauge('Speed relative to rotating Earth')
  const up = gauge('Vertical speed, negative when descending')
  const drift = gauge('Horizontal speed relative to the surface')
  const fuel = gauge('Fuel remaining')
  const engine = gauge('Commanded throttle')
  const heat = gauge('Hull heat')
  const shield = gauge('Heat shield mass remaining')
  const temperature = gauge('Heat shield temperature')
  const ambient = gauge('Ambient pressure')
  const dynamic = gauge('Dynamic pressure')
  function show({ picture: s }, side) {
    const view = side === 2 ? 'cockpit' : side === -1 ? 'reverse' : 'chase'
    if (root.dataset.view !== view) root.dataset.view = view
    const gap = s.contact?.stats.padClearance ?? s.padGap
    const hull = s.shield.hullWarning
    const status = s.shield.shieldWarning
    if (s.altitude >= 10000) altitude('Alt km', (s.altitude / 1000).toFixed(1))
    else altitude('Alt m', s.altitude.toFixed(0))
    if (gap !== undefined) {
      if (Math.abs(gap) < 1) ground('Pads mm', rate(gap * 1000))
      else ground('Pads m', rate(gap))
    } else if (s.clearance >= 10000) ground('AGL km', (s.clearance / 1000).toFixed(1))
    else ground('AGL m', rate(s.clearance))
    speed('Surface m/s', rate(s.relativeSpeed))
    up('Up m/s', rate(s.up))
    drift('Drift m/s', rate(s.drift))
    fuel('Fuel kg', s.fuel.toFixed(0))
    engine('Engine %', s.throttle > 0 && s.throttle < 0.005 ? '<1' : (100 * s.throttle).toFixed(0))
    shield('Shield kg', s.ablator.toFixed(1), status === 'depleted' ? 'danger' : status)
    heat('Hull heat %', (100 * s.ship.heat).toFixed(0), hull && hull !== 'hot' ? 'danger' : hull)
    temperature('Shield K', s.shield.temperatureK.toFixed(1))
    pressure(ambient, 'Ambient', s.air.pressurePa)
    pressure(dynamic, 'Dynamic', s.air.dynamicPa)
  }
  return { show, dispose: () => root.remove() }
}
