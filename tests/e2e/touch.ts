import type { Locator, Page } from '@playwright/test'

export async function point(button: Locator, id: number) {
  const b = (await button.boundingBox())!
  return { id, x: b.x + b.width / 2, y: b.y + b.height / 2 }
}
type Contact = Awaited<ReturnType<typeof point>>
export async function contacts(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  return (
    type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
    ...touchPoints: Contact[]
  ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
}

// Runs in the page. Read keyboard pitch, then yaw from a substitute gamepad.
export function probeAxes(id: string) {
  const pad = {
    id,
    mapping: 'standard',
    index: 0,
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array(17).fill({ pressed: false, value: 0 }),
  }
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] })
  const { read, keys } = window.targetView
  const { pitch } = read()
  pad.axes[0] = -1
  const { yaw } = read()
  Reflect.deleteProperty(navigator, 'getGamepads')
  return { pitch, yaw, keys: keys() }
}
