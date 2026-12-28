import { writeFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { instrumentFace } from './cockpit'

export function snap(page: Page, name: string) {
  return page.screenshot({ path: test.info().outputPath(name + '.png') })
}

export async function readableAction(control: Locator) {
  const contrast = await control.evaluate((button) => {
    const style = getComputedStyle(button)
    function luminance(value: string) {
      const rgb = value
        .match(/\d+(?:\.\d+)?/g)!
        .slice(0, 3)
        .map((c) => {
          const n = Number(c) / 255
          return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4
        })
      return 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!
    }
    if (style.backgroundColor.startsWith('rgba')) return 0
    const a = luminance(style.color)
    const b = luminance(style.backgroundColor)
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  })
  expect(contrast).toBeGreaterThanOrEqual(4.5)
}

export async function reachable(control: Locator, ratio = 0.99) {
  await expect(control).toBeInViewport({ ratio })
  const hit = await control.evaluate((node) => {
    const { x, y, width, height } = node.getBoundingClientRect()
    const clear = (u: number, v: number) => node.contains(document.elementFromPoint(x + u, y + v))
    return (
      width >= 44 &&
      height >= 44 &&
      clear(width / 2, height / 2) &&
      [4, width - 4].every((u) => [4, height - 4].every((v) => clear(u, v)))
    )
  })
  expect(hit, String(control)).toBe(true)
}

// Keep the same scheduled presentation in both shots. The sound owner lives
// outside the HUD's flight subtree and counts even when its menu is closed.
export async function opening(
  page: Page,
  name: string,
  touch: boolean,
  face?: ReturnType<typeof instrumentFace>,
) {
  const count = await measureHud(page, name, touch, face)
  expect.soft(100 * count.occupied, name).toBeLessThanOrEqual(15 * count.width * count.height)
}

// A deliberately opened drawer gets its own measurements. Its controls
// still need to leave the physical flight instruments readable.
export async function steeringTray(
  page: Page,
  name: string,
  face: ReturnType<typeof instrumentFace>,
) {
  await expect(page.locator('.tgu > section')).toBeVisible()
  await expect(page.locator('.axes button:visible')).toHaveCount(16)
  await measureHud(page, name + '-tray', true, face)
}

async function measureHud(
  page: Page,
  name: string,
  touch: boolean,
  face?: ReturnType<typeof instrumentFace>,
) {
  const scene = await page.evaluate(() => ({
    build: document.documentElement.dataset.build,
    backend: document.querySelector<HTMLCanvasElement>('#space')!.dataset.backend,
    preset: (
      performance.getEntriesByName('scene-budget').at(-1) as PerformanceMark
    ).detail.views.at(-1).preset,
    viewport: [innerWidth, innerHeight],
    dpr: devicePixelRatio,
    sound: document.querySelector<HTMLElement>('.flight-sound')!.dataset.phase,
    camera: document.querySelector('.cycleView span')!.textContent,
    throttle: document.querySelector('.thrust')!.textContent,
    palette: document.querySelector('.tgu.safe') ? 'safe' : 'standard',
    font: getComputedStyle(document.querySelector('.tgu')!).fontSize,
    ticks: window.lunarClock.snapshot().ticks,
  }))
  // WebKit can report zero maxTouchPoints even when the test uses real taps.
  const frame = { ...scene, input: touch ? 'touch' : 'pointer' }
  await snap(page, name)
  const mask = await page.screenshot({
    path: test.info().outputPath(name + '-mask.png'),
    omitBackground: true,
    style: 'html,body {background:transparent!important} #space {visibility:hidden!important}',
  })
  const count = await page.evaluate(
    async ({ png, face }) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0))
      const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const canvas = document.createElement('canvas')
      const width = (canvas.width = bmp.width)
      const height = (canvas.height = bmp.height)
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(bmp, 0, 0)
      bmp.close()
      const rgba = ctx.getImageData(0, 0, width, height).data
      let occupied = 0
      for (let i = 3; i < rgba.length; i += 4) if (rgba[i]) occupied++
      let covered = 0
      if (face) {
        for (let y = Math.ceil(face.top * height); y < Math.floor(face.bottom * height); y++)
          for (let x = Math.ceil(face.left * width); x < Math.floor(face.right * width); x++)
            if (rgba[4 * (y * width + x) + 3]) covered++
      }
      return { width, height, occupied, covered, ticks: window.lunarClock.snapshot().ticks }
    },
    { png: mask.toString('base64'), face },
  )
  await writeFile(test.info().outputPath(name + '.json'), JSON.stringify({ frame, count }))
  expect(count.ticks).toBe(frame.ticks)
  expect(count.occupied).toBeGreaterThan(0)
  if (face) expect.soft(count.covered, name + ' covers cockpit instruments').toBe(0)
  return count
}
