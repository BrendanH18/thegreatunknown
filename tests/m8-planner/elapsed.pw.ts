import { expect, test, type Locator, type Page } from '@playwright/test'
import type { Burn } from '../../src/core/contracts'
import { lowDetail } from '../e2e/lowDetail'
import { advance, installClock } from '../lunar/clock'
import { snap } from '../m6-onboarding/view'

async function reference(chart: Locator) {
  const note = await chart.locator('.epochNote').textContent()
  return Number(/T₀ ([\d.]+) s/.exec(note!)![1])
}

// Check the actual committed plan independently of the displayed delay.
function savedBurn(page: Page) {
  return page.evaluate(
    () =>
      new Promise<Burn | undefined>((resolve, reject) => {
        const open = indexedDB.open('thegreatunknown-archive')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const read = open.result.transaction('slots').objectStore('slots').get('sol')
          read.onerror = () => reject(read.error)
          read.onsuccess = () => {
            const data = read.result && JSON.parse(new TextDecoder().decode(read.result.bytes))
            resolve(data?.record.voyage.snapshot.nodes[0])
          }
          open.result.close()
        }
      }),
  )
}

test.beforeEach(async ({ page }) => {
  await lowDetail(page)
  await page.addInitScript(installClock)
})

test.describe('390px touch', () => {
  test.use({ viewport: { width: 390, height: 720 }, hasTouch: true })

  test('editing Normal after an aborted lesson keeps the original burn time', async ({ page }) => {
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const chart = page.getByRole('dialog', { name: 'Orbit planner' })
    const time = chart.locator('[name=time]')
    const normal = chart.locator('[name=normal]')
    await page.goto('/play')
    await button('Start tutorial').tap()
    await page.locator('.scan').tap()
    await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'scanning')
    await advance(page, 260)
    await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'collect')
    await page.locator('.scan').tap()
    await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'orbit')
    await page.keyboard.press('m')
    await button('Use 10 m/s').tap()
    await expect(time).toHaveValue('60')
    const epoch = (await reference(chart)) + 60
    await button('Add burn').tap()
    await button('Execute next burn').tap()
    await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'countdown')
    await advance(page, 80)
    await button('Abort burn').tap()
    await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'stopped')
    await page.keyboard.press('m')
    await expect(chart.locator('.forecast')).toContainText('1 of 1 burns covered')
    await normal.fill('3')
    await expect(time).toBeInViewport({ ratio: 1 })
    const now = await reference(chart)
    await snap(page, 'elapsed')
    await expect(time).toHaveValue('58.667')
    await expect(time).toHaveAccessibleDescription(`Rounded. Exact T+ ${epoch - now} s.`)
    await expect(time.locator('..')).toContainText('≈')
    // Changing direction after an abort offers Reset. Changing the delay
    // deliberately should remove the approximation until Reset restores it.
    await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'reset')
    await expect(button('Use 60 s')).toBeHidden()
    await time.fill('60')
    await expect(time).toHaveValue('60')
    await expect(time.locator('..')).not.toContainText('≈')
    await button('Reset').tap()
    await expect(time).toHaveValue('58.667')
    await normal.fill('3')
    await button('Update burn').tap()
    await expect
      .poll(() => savedBurn(page))
      .toEqual({ time: epoch, prograde: 10, normal: 3, radial: 0 })
    await expect(time).toHaveValue('58.667')
  })
})

test('precise pilot time survives selection, a cancelled drag and explicit retiming', async ({
  page,
}) => {
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const button = (name: string) => chart.getByRole('button', { name, exact: true })
  const time = chart.locator('[name=time]')
  const slider = chart.getByRole('slider', { name: 'Adjust time' })
  const input = '90.123456789'
  await page.goto('/play?mode=sol')
  await expect(page.locator('#space')).toBeFocused({ timeout: 60_000 })
  await page.keyboard.press('m')
  await time.fill(input)
  const epoch = (await reference(chart)) + Number(input)
  await chart.locator('[name=prograde]').fill('15')
  await button('Add burn').click()
  await button('+ New').click()
  await chart.getByLabel('Planned burn').selectOption('0')
  await expect(time).toHaveValue(input)
  await button('Return to flight').click()
  await advance(page, 80)
  await page.keyboard.press('m')
  await expect(chart.locator('.forecast')).toContainText('1 of 1 burns covered')
  const now = await reference(chart)
  const display = '88.79'
  await expect(time).toHaveValue(display)
  await snap(page, 'desktop')

  // Locate the painted square in the actual chart, then interrupt a real
  // mouse drag by releasing capture before pointerup.
  const canvas = chart.locator('canvas')
  const handle = await canvas.evaluate((c: HTMLCanvasElement) => {
    const { width, height } = c
    const pixels = c.getContext('2d')!.getImageData(0, 0, width, height).data
    let run = 0
    for (let i = 0; i < pixels.length; i += 4) {
      run = pixels[i]! > 230 && pixels[i + 1]! > 155 && pixels[i + 2]! < 145 ? run + 1 : 0
      if (run >= 7) {
        const box = c.getBoundingClientRect()
        return { x: box.left + ((i / 4) % width) - 3, y: box.top + Math.floor(i / 4 / width) }
      }
    }
    throw new Error('Missing burn marker')
  })
  await chart.locator('[name=normal]').fill('2')
  await page.mouse.move(handle.x, handle.y)
  await page.mouse.down()
  await canvas.evaluate((c: HTMLCanvasElement) =>
    c.addEventListener(
      'pointermove',
      (e) => {
        c.releasePointerCapture(e.pointerId)
      },
      { once: true },
    ),
  )
  await page.mouse.move(handle.x, handle.y - 70)
  await expect(time).not.toHaveValue(display)
  await page.mouse.up()
  await expect(time).toHaveValue(display)
  await expect(slider).toHaveValue(String(Math.round(epoch - now)))
  await button('Update burn').click()
  await expect.poll(() => savedBurn(page)).toMatchObject({ time: epoch, normal: 2 })

  await slider.press('ArrowRight')
  await expect(time).toHaveValue(String(Math.round(epoch - now) + 1))
  await expect(time.locator('..')).not.toContainText('≈')
  await button('Reset').click()
  await expect(time).toHaveValue(display)
  // Entering even the same digits deliberately chooses a new instant.
  await time.fill('')
  await expect(button('Update burn')).toBeDisabled()
  await time.fill(display)
  await button('Update burn').click()
  await expect.poll(() => savedBurn(page)).toMatchObject({ time: now + Number(display) })
})

test('taking over an Autopilot burn retains its computed epoch', async ({ page }) => {
  await page.goto('/play?mode=sol')
  await expect(page.locator('#space')).toBeFocused({ timeout: 60_000 })
  await page.keyboard.press('y')
  const computer = page.getByRole('dialog', { name: 'Autopilot' })
  await computer.getByText('Change altitude', { exact: true }).click()
  await computer.locator('[name=altitude]').fill('600')
  await computer.getByRole('button', { name: 'Engage' }).click()
  await advance(page, 80)
  await expect(page.locator('.guidance')).toHaveAttribute('data-auto', 'burning')
  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  await expect(chart.locator('.validation')).toContainText('The autopilot is flying this burn')
  const note = await chart.locator('.epochNote').textContent()
  const epoch = (await reference(chart)) + Number(/Exact T\+ ([\d.]+) s/.exec(note!)![1])
  await chart.locator('[name=normal]').fill('2')
  await chart.getByRole('button', { name: 'Update burn' }).click()
  await expect(chart.locator('.validation')).toBeEmpty()
  await expect.poll(() => savedBurn(page)).toMatchObject({ time: epoch, normal: 2 })
})
