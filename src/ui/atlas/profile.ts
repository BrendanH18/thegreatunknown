import type { AtlasInspection, AtlasSample, Destination, StarSystem } from '../../core/contracts'
import { name } from './geometry'
import { previewPair } from './profileBinary'
import {
  au,
  binary,
  blackbody,
  estimates,
  planets,
  ruler,
  solarLight,
  solarMass,
  year,
} from './profileModel'
import './profile.css'

function text(tag: string, value: string) {
  const node = document.createElement(tag)
  node.textContent = value
  return node
}

function number(value: number) {
  return Number(value.toPrecision(3)).toString()
}
const distance = (metres: number) => number(metres / au) + ' AU'

function facts(destination: Destination, paired: boolean) {
  const { star } = destination
  const model = estimates(destination)
  const tint = blackbody(star.temperature)
  const box = document.createElement('div')
  box.className = 'starFacts'
  box.innerHTML = `
    <div class="starIntro">
      <div class="photosphere" aria-hidden="true"></div>
      <div><div class="starSource"></div><h3></h3><div class="starAddress"></div></div>
    </div>
    <dl></dl>`
  if (tint) box.style.setProperty('--tint', tint)
  else box.querySelector('.photosphere')!.remove()
  box.querySelector('h3')!.textContent = name(star)
  box.querySelector('.starAddress')!.textContent = star.id
  box.querySelector('.starSource')!.textContent =
    star.id === 'sun'
      ? 'Solar reference'
      : star.id.startsWith('hyg/')
        ? 'HYG catalogue'
        : 'Generated system'
  const list = box.querySelector('dl')!
  function row(key: string, value: string) {
    const item = document.createElement('div')
    item.append(text('dt', key), text('dd', value))
    list.append(item)
    return item
  }
  row('Spectral class', star.spectralClass || 'Unknown')
  row('Mass', number(star.mass / solarMass) + ' M☉')
  row('Temperature', tint ? Math.round(star.temperature) + ' K' : 'Unknown')
  const colour = row('Blackbody colour', tint ?? 'Unknown')
  if (tint) colour.className = 'swatch'
  if (model) {
    row('Luminosity', number(model.luminosityWatts / solarLight) + ' L☉')
    row('Main-sequence life', number(model.lifetimeSeconds / year / 1e9) + ' Gyr')
    row('Habitable zone', number(model.habitableInner / au) + '–' + distance(model.habitableOuter))
    row('Frost line', distance(model.frostLine))
  }
  const provenance =
    star.id === 'sun'
      ? 'Solar units for mass and luminosity. Lifetime and zones are estimates.'
      : star.id.startsWith('hyg/')
        ? destination.available
          ? 'Mass, temperature and other stellar values are estimates. Planets are simulated.'
          : 'Observation only. Stellar properties are estimates. No planetary model is available.'
        : 'Simulated stars and planets. Stellar properties and zones are estimates.'
  box.append(text('p', provenance + (paired ? ' Values and climate zones use star A alone.' : '')))
  if (!model) box.append(text('p', 'No luminosity, lifetime or climate estimates for this star.'))
  return box
}

function chart(destination: Destination, system?: StarSystem) {
  const box = document.createElement('div')
  box.className = 'starOrbits'
  box.append(text('h4', 'Planet orbits'))
  const paths = system ? planets(system) : []
  if (!paths.length) {
    const empty = system
      ? 'No primary planet orbits in this model.'
      : 'No verified system available.'
    box.append(text('p', empty))
    return box
  }
  const model = estimates(destination)
  const low = Math.min(...paths.map((p) => p.near), model?.habitableInner ?? Infinity)
  const high = Math.max(...paths.map((p) => p.far), model?.frostLine ?? 0)
  const { left, right, percent } = ruler(low, high)
  const pos = (metres: number) => percent(metres) + '%'
  box.append(text('p', 'Semi-major axis · logarithmic distance in AU'))
  const grid = document.createElement('div')
  grid.className = 'orbitGrid'
  if (model) {
    grid.style.setProperty('--inner', pos(model.habitableInner))
    grid.style.setProperty('--outer', pos(model.habitableOuter))
    grid.style.setProperty('--frost', pos(model.frostLine))
  }
  const ticks = document.createElement('div')
  ticks.className = 'orbitTicks'
  for (let i = left; i <= right; i++) {
    const mark = text('span', number(10 ** i))
    mark.style.left = ((i - left) * 100) / (right - left) + '%'
    ticks.append(mark)
  }
  grid.append(ticks)
  for (const { body, axis, near, far, period } of paths) {
    const item = document.createElement('details')
    const title = document.createElement('summary')
    const track = document.createElement('span')
    track.className = 'orbitTrack'
    if (model) track.append(document.createElement('i'))
    track.style.setProperty('--axis', pos(axis))
    track.style.setProperty('--near', pos(near))
    track.style.setProperty('--far', pos(far))
    track.style.setProperty('--planet', '#' + body.color.toString(16).padStart(6, '0'))
    title.append(text('span', body.name), track, text('span', distance(axis)))
    const duration = period >= year ? number(period / year) + ' yr' : number(period / 86400) + ' d'
    const span = distance(near) + ' to ' + distance(far)
    item.append(title, text('p', body.kind + ' · ' + duration + ' per orbit · ' + span))
    grid.append(item)
  }
  box.append(grid)
  if (model) {
    const key = document.createElement('div')
    key.className = 'orbitKey'
    key.append(text('span', 'Habitable zone'), text('span', 'Frost line'))
    box.append(key)
  }
  box.append(text('p', 'Open a world for its orbital range and period. Markers are enlarged.'))
  return box
}

function render(
  { destination, system }: AtlasInspection,
  time: number | undefined,
  signal: AbortSignal,
) {
  const layout = document.createElement('div')
  layout.className = 'starLayout'
  const pair = system && binary(system, time)
  layout.append(facts(destination, !!pair))
  if (pair) layout.append(previewPair(pair, Number.isFinite(time), signal))
  layout.append(chart(destination, system))
  return layout
}

export function profile(atlas: HTMLDialogElement) {
  const modal = document.createElement('dialog')
  modal.className = 'starProfile'
  modal.ariaLabel = 'Star details'
  modal.innerHTML = `
    <div class="starBar"><b>Star details</b><button>Back to atlas</button></div>
    <div class="starScroll" tabindex="0" role="region" aria-label="System details">
      <div role="status"></div>
      <div class="starContent"></div>
    </div>`
  const back = modal.querySelector('button')!
  const scroll = modal.querySelector<HTMLElement>('.starScroll')!
  const status = modal.querySelector('[role=status]')!
  const content = modal.querySelector('.starContent')!
  let request: AbortController | undefined
  let trigger: HTMLElement | undefined
  let disposed = false

  async function load(sample: AtlasSample, id: string, signal: AbortSignal) {
    try {
      if (!sample.inspect) {
        status.textContent = 'Star details are unavailable for this atlas.'
        return
      }
      const result = await sample.inspect(id, signal)
      if (signal.aborted) return
      if (result.destination.star.id !== id || (result.system && result.system.star.id !== id))
        throw Error('Star identity changed')
      content.replaceChildren(render(result, sample.time, signal))
      status.textContent = 'Loaded ' + name(result.destination.star)
    } catch {
      if (!signal.aborted) status.textContent = 'Could not verify this star. Go back and try again.'
    }
  }
  function open(sample: AtlasSample, id: string) {
    if (disposed || !atlas.open) return
    request?.abort()
    request = new AbortController()
    content.replaceChildren()
    status.textContent = 'Checking star and orbits…'
    if (!modal.open) {
      const active = document.activeElement
      trigger = active instanceof HTMLElement && atlas.contains(active) ? active : undefined
      atlas.append(modal)
      modal.showModal()
    }
    back.focus()
    scroll.scrollTop = 0
    void load(sample, id, request.signal)
  }
  function close() {
    request?.abort()
    request = undefined
    content.replaceChildren()
    modal.close()
    if (atlas.open && trigger?.isConnected) trigger.focus({ preventScroll: true })
    trigger = undefined
  }
  back.onclick = close
  modal.oncancel = (event) => {
    event.preventDefault()
    close()
  }
  modal.onclose = () => {
    if (!modal.open && request) close()
  }
  atlas.addEventListener('close', close)
  function dispose() {
    disposed = true
    atlas.removeEventListener('close', close)
    close()
    modal.remove()
  }
  return { open, close, dispose }
}
