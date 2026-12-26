import type { Binding, FieldSample, LandingDisplay, SampleKind, Settings } from '../core/contracts'
import { boardingRadius, radioRange, sampleLimit, samplingRadius } from '../core/field'
import { defaultSettings } from '../core/settings'
import { key } from './readings'

const names: Record<SampleKind, string> = {
  vein: 'Vein',
  fragment: 'Fragment',
  core: 'Core',
  ridge: 'Ridge',
}
const pageSize = 12

// Use the calendar only to lay out simulation seconds from J2000 noon.
// Very distant epochs can exceed the browser's calendar range.
function timestamp(seconds: number) {
  const calendar = new Date(Date.UTC(2000, 0, 1, 12) + Math.floor(seconds) * 1000)
  if (!Number.isFinite(calendar.getTime())) return seconds.toFixed(2) + ' s from J2000 TDB'
  const [day, time] = calendar.toISOString().split('T')
  return day + ' ' + time!.slice(0, 8) + ' TDB'
}

function coordinates(sample: FieldSample) {
  const { latitude, longitude } = sample
  return (
    Math.abs(latitude).toFixed(6) +
    (latitude < 0 ? '° S' : '° N') +
    ' · ' +
    Math.abs(longitude).toFixed(6) +
    (longitude < 0 ? '° W' : '° E')
  )
}

/** Build just the requested page on demand. A flight can hold 2,048 samples. */
export function expeditionLog(
  deck: HTMLElement,
  settings: Pick<Settings, 'bindings'> = defaultSettings(),
) {
  const dialog = document.createElement('dialog')
  dialog.className = 'ldJournal'
  dialog.ariaLabel = 'Field log'
  dialog.innerHTML = `
    <header><div><small>Surface survey</small><b>Field log</b></div>
      <button aria-label="Close field log" autofocus>Close</button></header>
    <div class="ldRecords" tabindex="0" role="region" aria-label="Sample records">
      <p></p><ol></ol>
      <details><summary>Walking controls</summary>
        <p></p>
        <p>On a standard gamepad, move with the left stick and turn with the right. Hold the right trigger for brisk pace. Switch targets with the shoulder buttons. Press the D-pad up to face the target and down to collect a sample or board.</p>
        <p>Face target turns you in place. Stay within ${radioRange / 1000} km of the ship for radio contact. Collect within ${samplingRadius} m and board within ${boardingRadius} m.</p>
      </details>
    </div>
    <footer><button>Newer</button><span role="status"></span><button>Older</button></footer>`
  deck.append(dialog)
  const records = dialog.querySelector<HTMLElement>('.ldRecords')!
  const summary = records.querySelector('p')!
  const list = records.querySelector('ol')!
  const walking = records.querySelector('details p')!
  const newer = dialog.querySelector<HTMLButtonElement>('footer button')!
  const older = dialog.querySelector<HTMLButtonElement>('footer button:last-child')!
  const count = dialog.querySelector('span')!
  dialog.querySelector('button')!.onclick = () => dialog.close()
  dialog.onkeydown = (e) => e.stopPropagation()
  dialog.onclick = (e) => e.stopPropagation()

  function open(display: LandingDisplay) {
    const { samples = [], excursion } = display
    const name = (action: Binding) => key(settings.bindings, action, '')
    walking.textContent =
      `Hold ${name('pitchUp')} or ${name('pitchDown')} to walk. ` +
      `${name('yawLeft')} and ${name('yawRight')} turn. ` +
      `${name('rollLeft')} and ${name('rollRight')} move sideways. ` +
      'Hold Shift or tap Brisk to walk faster.'
    const total = samples.length
    const context = excursion
      ? display.reading.name + ' · ' + excursion.walker.distance.toFixed(1) + ' m walked. '
      : display.phase === 'supported'
        ? ''
        : 'Flight continues while you read. '
    summary.textContent =
      context +
      (!total
        ? 'Walk to a marked site and collect your first sample.'
        : total === sampleLimit
          ? 'Field log full.'
          : 'Newest samples first.')
    function show(page: number) {
      const start = total - page * pageSize
      const end = Math.max(start - pageSize, 0)
      list.replaceChildren()
      for (let i = start - 1; i >= end; i--) {
        const sample = samples[i]!
        const item = document.createElement('li')
        const title = document.createElement('b')
        const report = display.sampleReport?.(sample)
        const body =
          report?.world ??
          (sample.bodyId === display.reading.bodyId ? display.reading.name : sample.bodyId)
        title.textContent = `#${i + 1}   ${names[sample.kind]} · ${body}`
        const position = document.createElement('div')
        position.textContent =
          coordinates(sample) + ' · ' + sample.altitude.toFixed(1) + ' m altitude'
        const time = document.createElement('div')
        time.textContent = timestamp(sample.time)
        time.title = sample.time.toFixed(2) + ' s from J2000 TDB'
        item.append(title, position, time)
        if (report) item.append(report.finding)
        list.append(item)
      }
      newer.hidden = older.hidden = total <= pageSize
      newer.disabled = page === 0
      older.disabled = end === 0
      newer.onclick = () => show(page - 1)
      older.onclick = () => show(page + 1)
      count.textContent =
        total <= pageSize
          ? `${total} sample${total === 1 ? '' : 's'}`
          : `${end + 1}–${start} of ${total}`
      records.scrollTop = 0
    }
    show(0)
    dialog.showModal()
  }
  return { open, close: () => dialog.close() }
}
