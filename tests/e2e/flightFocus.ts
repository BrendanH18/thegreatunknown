import { expect, type Locator } from '@playwright/test'

// Record the state in the activating event itself. Waiting for a locator
// after the click can miss a lost key while the next frame is pending.
export async function returnToControls(button: Locator, via: 'click' | 'tap' | 'Enter' = 'click') {
  const handoff = await button.evaluateHandle((control) => {
    const result = { flightFocused: false }
    control.addEventListener(
      'click',
      () => {
        result.flightFocused =
          !document.querySelector('dialog[open]') && document.activeElement?.id === 'space'
      },
      { once: true },
    )
    return result
  })
  try {
    if (via === 'Enter') await button.press('Enter')
    else await button[via]()
    expect(await handoff.jsonValue()).toEqual({ flightFocused: true })
  } finally {
    await handoff.dispose()
  }
}
