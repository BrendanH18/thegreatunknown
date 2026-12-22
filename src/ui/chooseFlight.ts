import type { OpeningChoice } from '../flight/continueFlight'
import { modeNames, saveDescription } from './saveDescription'

// Allow offline play during a slow sign-in or a pending upload. A slow
// response alone never counts as evidence that this is a first flight.
export async function checkCloud(sync: Promise<void>, signal: AbortSignal) {
  const status = document.querySelector<HTMLElement>('#status')!
  const skip = document.createElement('button')
  const group = document.createElement('div')
  group.className = 'flight-choices'
  skip.textContent = 'Continue without checking cloud saves'
  group.append(skip)
  const timer = setTimeout(() => {
    status.textContent = 'Still checking cloud saves…'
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
  signIn?: () => void,
) {
  const status = document.querySelector<HTMLElement>('#status')!
  const group = document.createElement('div')
  group.className = 'flight-choices'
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
    function button(title: string, detail: string, action: () => void) {
      const control = document.createElement('button')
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
    function confirm(cloud: OpeningChoice) {
      const device = options.find((o) => o.source === 'device' && o.mode === cloud.mode)
      status.textContent =
        'Replace the ' +
        modeNames[cloud.mode] +
        ' save on this device? The previous copy stays available until the next import or restore.'
      group.replaceChildren()
      button('Cancel', device ? 'Keep on this device · ' + saveDescription(device) : '', list)
      button('Replace device save', 'Cloud · ' + saveDescription(cloud), () => finish(cloud))
      group.querySelector('button')?.focus()
    }
    function list() {
      const recovery = options.some((item) => item.source === 'autosave')
      status.textContent =
        notice ||
        (recovery
          ? 'Recover the autosave on this device or choose another flight.'
          : 'Choose a saved flight to continue, or start a new one.')
      if (recovery) status.append(' The next autosave replaces this recovery copy.')
      group.replaceChildren()
      for (const option of options) {
        const mode = modeNames[option.mode]
        const cloud = option.source === 'cloud'
        const recover = option.source === 'autosave'
        const title = recover
          ? 'Recover ' + mode
          : cloud && option.replaces
            ? 'Review cloud save for ' + mode
            : 'Continue ' + mode
        const source = recover ? 'Autosave' : cloud ? 'Cloud' : 'On this device'
        button(title, source + ' · ' + saveDescription(option), () =>
          option.replaces ? confirm(option) : finish(option),
        )
      }
      if (signIn) button('Sign in', '', signIn)
      else if (notice) button('Check saves again', '', () => finish('retry'))
      button(
        'New flight',
        'Start Sol Campaign at Earth. Your manual saves stay on this device.',
        () => finish(),
      )
      group.querySelector('button')?.focus()
    }
    status.after(group)
    list()
  })
}
