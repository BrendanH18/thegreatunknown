import { expect, type Locator, type Page } from '@playwright/test'
import { reachable } from '../m6-onboarding/view'

declare global {
  interface Window {
    devices: AudioContext[]
    meter?: AnalyserNode
    holdResume?: boolean
    finishResume?: () => void
  }
}

export async function listen(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify({ scale: 0.5 }))
    window.devices = []
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options)
        window.devices.push(this)
      }
      override async resume() {
        await super.resume()
        if (window.holdResume)
          await new Promise<void>((resolve) => {
            window.finishResume = resolve
          })
      }
    }
    // An additional read-only branch on the real master. The destination,
    // browser audio clock, activation and original PCM all remain in use.
    AudioNode.prototype.connect = new Proxy(AudioNode.prototype.connect, {
      apply(connect, source: AudioNode, args: unknown[]) {
        if (args[0] === source.context.destination) {
          window.meter = source.context.createAnalyser()
          Reflect.apply(connect, source, [window.meter])
        }
        return Reflect.apply(connect, source, args)
      },
    })
  })
}

export const states = (page: Page) => page.evaluate(() => window.devices.map((c) => c.state))

export async function signal(page: Page, stage: string, audible: boolean) {
  await page.waitForFunction(
    () => window.meter?.context === window.devices.at(-1) && !!window.meter,
  )
  const start = await page.evaluate(() => window.meter!.context.currentTime)
  await page.waitForFunction((t) => window.meter!.context.currentTime > t + 0.25, start)
  const peak = await page.evaluate(() => {
    const tap = window.meter!
    const samples = new Float32Array(tap.fftSize)
    tap.getFloatTimeDomainData(samples)
    return Math.max(...samples.map(Math.abs))
  })
  console.log(stage, 'peak', peak, await states(page))
  if (audible) expect(peak).toBeGreaterThan(0.00001)
  else expect(peak).toBe(0)
}

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

export async function flight(page: Page, search = '?mode=sol') {
  await page.goto('/play' + search)
  if (!new URLSearchParams(search).has('mode')) await button(page, 'Fly on my own').click()
  // A startup failure leaves the recovery button visible until the pilot restarts.
  const active = page.locator('body[data-flight="active"]')
  const restart = page.locator('#retry:visible')
  await expect(active.or(restart)).toHaveCount(1, { timeout: 60000 })
  if (await restart.isVisible()) {
    const failure = (await page.consoleMessages()).findLast((m) =>
      m.text().startsWith('Flight startup failed'),
    )
    const reason = await failure
      ?.args()[1]
      ?.evaluate((error) => (error instanceof Error ? error.message : String(error)))
    throw new Error(reason ?? (await page.locator('#status').innerText()))
  }
  const sound = page.getByRole('group', { name: 'Flight sound' })
  await expect(sound).toHaveAttribute('data-phase', 'fresh')
  expect(await states(page)).toEqual([])
  return sound
}

// A visible icon does not establish which button receives a touch.
export const touchTarget = (control: Locator) => reachable(control, 1)

/** Install one idle standard gamepad. Returns its right trigger. */
export async function simulatePad(page: Page) {
  await page.addInitScript(() => {
    const pad = {
      id: 'simulated',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
  })
  return (value: number) =>
    page.evaluate((v) => {
      Object.assign(navigator.getGamepads()[0]!.buttons[7]!, { value: v, pressed: v > 0.5 })
    }, value)
}
