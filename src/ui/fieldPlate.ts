import { solarSystem } from '../universe'
import type { JournalSample } from './codex'

type RecordEntry = NonNullable<ReturnType<JournalSample['records']['entry']>>
type Model = NonNullable<NonNullable<RecordEntry['discovery']>['body']>

// Read the same validated Sol model as flight, once on first use. The
// reference is independent of the pilot's alias and of visits to Sol.
function earthReference() {
  const { radius, mu } = solarSystem().bodies.find((body) => body.id === 'earth')!
  const potential = mu / radius
  return { radius, gravity: potential / radius, escape: Math.sqrt(2 * potential) }
}
let earth: ReturnType<typeof earthReference> | undefined

export function earthRatios({ radiusM, atMeanRadius }: Model) {
  earth ??= earthReference()
  const { gravityMPerS2, escapeSpeedMPerS } = atMeanRadius
  return {
    radius: radiusM === null ? null : radiusM / earth.radius,
    gravity: gravityMPerS2 === null ? null : gravityMPerS2 / earth.gravity,
    escape: escapeSpeedMPerS === null ? null : escapeSpeedMPerS / earth.escape,
  }
}

const number = new Intl.NumberFormat('en', { maximumSignificantDigits: 4 })
function reading(value: number | null, unit = '×') {
  return value === null ? 'Unknown' : number.format(value) + unit
}

export function fieldPlate(body: Model, isEarth: boolean) {
  const ratios = earthRatios(body)
  const figure = document.createElement('figure')
  figure.className = 'field-plate'
  figure.ariaLabel = 'Earth comparison'
  figure.innerHTML = `
    <svg viewBox="-60 -60 120 120" fill="none" stroke="currentColor" aria-hidden="true">
      <path class="ticks" d="M-58 0H58M0 -58V58M-50 -4v8M50 -4v8M-4 -50h8M-4 50h8"/>
      <g class="model">
        <circle r="50" stroke-width="1.6"/>
        <g class="graticule">
          <ellipse rx="26" ry="50"/><ellipse rx="44" ry="50"/>
          <path d="M0 -50V50M-50 0H50M-43.3 -25H43.3M-43.3 25H43.3M-25 -43.3H25M-25 43.3H25"/>
        </g>
        <path d="M0 0H50M50 -4v8" stroke-width="2"/>
        <circle r="2" fill="currentColor"/>
      </g>
      <circle class="reference" r="50" stroke-width="2" stroke-dasharray="4 4"/>
    </svg>
    <figcaption>
      <strong></strong>
      <dl>
        <dt>Radius</dt><dd></dd>
        <dt>Gravity</dt><dd></dd>
        <dt>Escape speed</dt><dd></dd>
      </dl>
    </figcaption>`
  const svg = figure.querySelector('svg')!
  const reference = svg.querySelector('.reference')!
  // The concentric outlines share one linear scale. Never inflate a small
  // moon or a distant star's Earth reference to a minimum display radius.
  if (ratios.radius === null) svg.remove()
  else {
    const largest = Math.max(1, ratios.radius)
    svg.querySelector('.model')!.setAttribute('transform', `scale(${ratios.radius / largest})`)
    if (isEarth) reference.remove()
    else reference.setAttribute('transform', `scale(${1 / largest})`)
  }
  figure.querySelector('strong')!.textContent = isEarth
    ? 'Earth reference · 1×'
    : 'Relative to Earth'
  const values = isEarth
    ? [
        reading(body.radiusM === null ? null : body.radiusM / 1000, ' km'),
        reading(body.atMeanRadius.gravityMPerS2, ' m/s²'),
        reading(
          body.atMeanRadius.escapeSpeedMPerS === null
            ? null
            : body.atMeanRadius.escapeSpeedMPerS / 1000,
          ' km/s',
        ),
      ]
    : [reading(ratios.radius), reading(ratios.gravity), reading(ratios.escape)]
  figure.querySelectorAll('dd').forEach((dd, i) => (dd.textContent = values[i]!))
  if (!isEarth && ratios.radius !== null) {
    const key = document.createElement('div')
    key.className = 'scale-key'
    key.innerHTML = '<span>Model</span><span>Earth</span>'
    figure.querySelector('figcaption')!.append(key)
  }
  return figure
}
