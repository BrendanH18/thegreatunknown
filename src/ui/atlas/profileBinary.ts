import { au, type binary, blackbody, solarMass, year } from './profileModel'

type Pair = NonNullable<ReturnType<typeof binary>>

export function previewPair(pair: Pair, live: boolean, signal: AbortSignal) {
  const pane = document.createElement('div')
  pane.className = 'pairView'
  pane.innerHTML = `
    <h4>Binary orbit</h4>
    <div class="pairKey"></div>
    <svg viewBox="-180 -136 360 272" role="img"
      aria-label="Face-on orbits around the shared centre of mass, marked with a cross">
      <ellipse/><ellipse stroke-dasharray="3 4"/>
      <path d="M-5 0H5 M0 -5V5" stroke="white"/>
      <g><circle r="12" opacity=".16"/><circle r="8"/><text y="-13">A</text></g>
      <g><circle r="10" opacity=".16"/><circle r="6"/><text y="-13">B</text></g>
    </svg>
    <div class="pairReadout"><span></span><span></span></div>
    <div class="pairControls">
      <button>Play</button>
      <input type="range" min="0" max="1000" value="0" aria-label="Binary orbit phase">
      <button>Reset</button>
    </div>
    <div class="pairNote"></div>`
  const [play, reset] = pane.querySelectorAll('button')
  const range = pane.querySelector('input')!
  const [separation, offset] = pane.querySelectorAll('span')
  const marks = pane.querySelectorAll('g')
  const paths = pane.querySelectorAll('ellipse')
  const { f, axis, far, period, primary, body, companion, orbit } = pair
  const scale = 108 / (far * Math.max(f, 1 - f))
  const shares = [-f, 1 - f]
  const e = orbit.eccentricity
  shares.forEach((share, i) => {
    const star = i ? body : primary
    const tint = blackbody(star.temperature) ?? '#c0d6ea'
    const path = paths[i]!
    const radius = axis * scale * Math.abs(share)
    path.setAttribute('rx', String(radius))
    path.setAttribute('ry', String(radius * Math.sqrt(1 - e * e)))
    path.setAttribute('cx', String(-share * e * axis * scale))
    path.setAttribute('stroke', tint)
    marks[i]!.setAttribute('fill', tint)
  })
  const mass = (kg: number) => (kg / solarMass).toPrecision(3) + ' M☉'
  pane.querySelector('.pairKey')!.textContent =
    'A · ' + mass(primary.mass) + '   /   B · ' + companion.spectralClass + ' · ' + mass(body.mass)
  const years = period / year
  const duration =
    years >= 1 ? Number(years.toPrecision(4)) + ' yr' : (period / 86400).toPrecision(3) + ' d'
  const origin = live ? 'mission time' : 'orbit epoch'
  pane.querySelector('.pairNote')!.textContent =
    `Period ${duration}. Face-on around the centre of mass (+). Stars enlarged. ` +
    `24 s preview from ${origin} · flight stays paused.`

  let phase = 0
  let frame = 0
  function show(value: number) {
    phase = value
    const p = pair.sample(phase)
    for (let i = 0; i < 2; i++) {
      const factor = scale * shares[i]!
      marks[i]!.setAttribute('transform', 'translate(' + factor * p.x + ' ' + -factor * p.y + ')')
    }
    const distance = Math.hypot(p.x, p.y) / au
    separation!.textContent = distance.toPrecision(4) + ' AU apart'
    offset!.textContent = (phase * 100).toFixed(1) + '% elapsed'
    range.valueAsNumber = Math.round(phase * 1000)
    range.ariaValueText = offset!.textContent + ', ' + separation!.textContent
  }
  function pause() {
    cancelAnimationFrame(frame)
    frame = 0
    play!.textContent = 'Play'
  }
  play!.onclick = () => {
    if (signal.aborted) return
    if (frame) return pause()
    const start = performance.now() - phase * 24000
    function advance(now: number) {
      show((Math.max(0, now - start) / 24000) % 1)
      frame = requestAnimationFrame(advance)
    }
    play!.textContent = 'Pause'
    frame = requestAnimationFrame(advance)
  }
  range.oninput = () => {
    pause()
    show(range.valueAsNumber / 1000)
  }
  reset!.onclick = () => {
    pause()
    show(0)
  }
  signal.addEventListener('abort', pause, { once: true })
  document.addEventListener('visibilitychange', pause, { signal })
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', pause, { signal })
  show(0)
  return pane
}
