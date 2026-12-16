import type { Dispatch } from '../core/contracts'

// Only the live game installs this route. Opening it can request a pause,
// never supply a ship or authorise a transfer.
export let earthReturn: ((dispatch: Dispatch) => void) | undefined

export function installReturn(open: NonNullable<typeof earthReturn>, signal: AbortSignal) {
  earthReturn = open
  signal.addEventListener(
    'abort',
    () => {
      if (earthReturn === open) earthReturn = undefined
    },
    { once: true },
  )
}
