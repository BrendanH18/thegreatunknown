import type { FlightStart } from '../core/flightStart'
import type { OpeningChoice } from '../flight/continueFlight'
import type { SaveDetails } from '../game/saveDetails'
import { choiceDescription, flightNames, matchingPreviews } from './saveDescription'

function destinationName(start: FlightStart) {
  return flightNames[start.mode] + (start.mode === 'unknown' ? ' · Seed ' + start.seed : '')
}

// Allow offline play during a slow sign-in or a pending upload. A slow
// response alone never counts as evidence that this is a first flight.
export async function checkCloud(
  sync: Promise<void>,
  signal: AbortSignal,
  fresh: FlightStart | undefined,
  unreadable = false,
) {
  const status = document.querySelector<HTMLElement>('#status')!
  const skip = document.createElement('button')
  const group = document.createElement('div')
  group.className = 'flight-choices'
  skip.textContent = unreadable
    ? 'Review device saves'
    : fresh
      ? 'Start new flight · ' + destinationName(fresh)
      : 'Use device saves'
  skip.setAttribute('aria-describedby', 'status')
  group.append(skip)
  const timer = setTimeout(() => {
    status.textContent = unreadable
      ? 'Still checking cloud saves. Some device saves could not be opened. Wait for the check or review your options.'
      : fresh
        ? 'Still checking cloud saves. No device save is available for this flight. Wait for the check or start a new flight here. If the saves differ, you can choose which to keep.'
        : 'Still checking cloud saves. You can play offline, but this device may have older progress.'
    status.after(group)
  }, 3500)
  const cancel = () => skip.click()
  try {
    signal.throwIfAborted()
    signal.addEventListener('abort', cancel, { once: true })
    return await Promise.race([
      sync.then(() => true),
      new Promise<false>((resolve) => {
        skip.onclick = () => resolve(false)
      }),
    ])
  } finally {
    clearTimeout(timer)
    group.remove()
    signal.removeEventListener('abort', cancel)
  }
}

export function chooseFlight(
  options: OpeningChoice[],
  notice: string,
  signal: AbortSignal,
  signIn: (() => void) | undefined,
  launch: {
    future: OpeningChoice[]
    start: FlightStart
    previous: (SaveDetails & { seed?: number }) | undefined
    backup: boolean | undefined
  },
) {
  const status = document.querySelector<HTMLElement>('#status')!
  const group = document.createElement('div')
  group.className = 'flight-choices'
  const { start, previous, backup, future } = launch
  const occupied = previous || options.some((option) => option.mode === start.mode)
  const destination = destinationName(start)
  const now = new Date()
  function describe(option: OpeningChoice) {
    const others = options.filter((o) => o.mode === option.mode && o !== option)
    return (
      choiceDescription(option.mode, option, others, now) +
      (future.includes(option) ? ' · Future date' : '')
    )
  }
  type Choice = OpeningChoice | 'retry' | undefined
  return new Promise<Choice>((resolve, reject) => {
    const cancel = () => {
      group.remove()
      reject(signal.reason)
    }
    signal.throwIfAborted()
    signal.addEventListener('abort', cancel, { once: true })
    function finish(choice?: Choice) {
      signal.removeEventListener('abort', cancel)
      group.remove()
      resolve(choice)
    }
    function button(
      title: string,
      detail: string,
      action: () => void,
      emphasis?: 'continue' | 'replace',
    ) {
      const control = document.createElement('button')
      if (emphasis) control.dataset.action = emphasis
      control.textContent = title
      control.ariaLabel = title
      if (detail) {
        const small = document.createElement('span')
        small.textContent = control.ariaDescription = detail
        control.append(small)
      }
      control.onclick = action
      group.append(control)
    }
    function caution(message: string, action: string, detail: string, proceed: () => void) {
      status.textContent = message
      group.replaceChildren()
      button('Cancel', '', list)
      button(action, detail, proceed, 'replace')
      group.onkeydown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          list()
        }
      }
      group.querySelector('button')?.focus()
    }
    function confirm(cloud: OpeningChoice) {
      const device = options.find((o) => o.source === 'device' && o.mode === cloud.mode)
      caution(
        'Replace the ' +
          flightNames[cloud.mode] +
          ' save on this device? ' +
          (device ? describe(device) + '. ' : '') +
          'You can restore one previous flight per slot.' +
          (device && describe(device) === describe(cloud) ? ' ' + matchingPreviews : ''),
        'Replace device save',
        'Cloud · ' + describe(cloud),
        () => finish(cloud),
      )
    }
    function continueWith(device: OpeningChoice) {
      const interrupted = options.find((o) => o.source === 'autosave' && o.mode === device.mode)
      const keep = device.keepCurrent
      if (!keep || !interrupted) return finish(device)
      caution(
        'Keep the current ' +
          flightNames[device.mode] +
          ' save on this device? The interrupted flight (' +
          describe(interrupted) +
          ') moves to Flights → New & saved flights → Preserved copies for export. You can then recover a new interruption.' +
          (describe(interrupted) === describe(device) ? ' ' + matchingPreviews : ''),
        'Keep current flight',
        'On this device · ' + describe(device),
        () => finish({ ...device, load: keep }),
      )
      button(
        'Continue without archiving',
        'Ask again next time. New interruptions cannot be saved until you choose.',
        () => finish(device),
      )
    }
    function restart() {
      const local = previous
        ? 'Your first change, even selecting a target, backs up this save in Flights.' +
          (backup === false ? '' : ' This may replace an older backup on this device.')
        : options.some((item) => item.mode === start.mode && item.source === 'autosave')
          ? 'Your new flight will autosave on this device. You can still recover the interrupted flight.'
          : 'Progress will autosave on this device. If your cloud save differs, you can choose which flight to keep.'
      caution(
        'Start over in ' + destination + '? ' + local,
        'Start flight',
        previous
          ? 'Replacing · ' +
              choiceDescription(
                start.mode,
                previous,
                options.filter((o) => o.mode === start.mode && o.source !== 'device'),
                now,
              )
          : destination,
        () => finish(),
      )
    }
    function list() {
      group.onkeydown = null
      const recovery = options.some((item) => item.source === 'autosave')
      status.textContent =
        notice ||
        (recovery
          ? 'Recover the autosave on this device or choose another flight.'
          : options.length === 1 && occupied
            ? 'You have a saved flight. Continue where you left off or start over.'
            : 'Choose a saved flight to continue, or start a new one.')
      if (recovery) status.append(' Recovering continues that flight with autosave on.')
      if (future.length && options.length > 1)
        status.append(' A save time is ahead of this device’s clock.')
      group.replaceChildren()
      if (signIn) button('Sign in', 'Check cloud saves', signIn, 'continue')
      const previews = new Set<string>()
      for (const option of options) {
        const mode = flightNames[option.mode]
        const cloud = option.source === 'cloud'
        const recover = option.source === 'autosave'
        const title = recover
          ? 'Recover ' + mode
          : cloud && option.replaces
            ? 'Review cloud save for ' + mode
            : 'Continue ' + mode
        const source = recover ? 'Autosave' : cloud ? 'Cloud' : 'On this device'
        const preview = describe(option)
        previews.add(mode + ' · ' + preview)
        button(
          title,
          source + ' · ' + preview,
          () => (option.replaces ? confirm(option) : continueWith(option)),
          !signIn && options.length === 1 && !option.replaces ? 'continue' : undefined,
        )
      }
      if (previews.size < options.length) status.append(' ' + matchingPreviews)
      if (!signIn && notice) button('Check saves again', '', () => finish('retry'))
      button(
        occupied ? 'Start over…' : 'New flight',
        occupied ? 'New flight · ' + destination : 'Start ' + destination,
        occupied ? restart : () => finish(),
      )
      group.querySelector('button')?.focus()
    }
    status.after(group)
    list()
  })
}
