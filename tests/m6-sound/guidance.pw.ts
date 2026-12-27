import { expect, test } from '@playwright/test'
import { button, flight, listen, states, touchTarget } from './listen'

test('the speaker cannot take over Abort while the lesson yields to a pilot burn', async ({
  page,
}, info) => {
  await listen(page)
  const sound = await flight(page)
  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const time = chart.locator('input[name=time]')
  await expect(time).toBeEnabled({ timeout: 30000 })
  await time.fill('65')
  await chart.locator('input[name=prograde]').fill('24')
  await button(page, 'Add burn').tap()
  const execute = button(page, 'Execute next burn')
  await expect(execute).toBeEnabled({ timeout: 30000 })
  await execute.tap()
  await expect(chart).toBeHidden()
  const abort = page.locator('.guidance .abort')
  await expect(abort).toBeVisible()
  await page.locator('.lessonStart').tap()
  await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'busy')
  const options = sound.locator('.soundOptions')
  const armed = async () => {
    await expect(page.locator('.guidance .phase')).toHaveText(/^Guidance · (?!burning)/)
    await expect(page.locator('.thrust')).toHaveText('0%')
    await touchTarget(abort)
  }
  await armed()
  await touchTarget(options)
  await expect(button(page, 'Enable sound')).toBeHidden()
  await page.screenshot({ path: info.outputPath('armed-phone.png') })
  await options.press('Enter')
  await expect(button(page, 'Enable sound')).toBeFocused()
  await touchTarget(button(page, 'Enable sound'))
  await armed()
  await page.keyboard.press('Escape')
  await expect(page.locator('#space')).toBeFocused()

  for (const [width, height] of [
    [1440, 900],
    [844, 390],
    [320, 568],
    [320, 480],
    [320, 430],
    [360, 400],
    [387, 479],
    [480, 320],
  ] as const) {
    await page.setViewportSize({ width, height })
    await touchTarget(options)
    await armed()
    await page.screenshot({ path: info.outputPath(`armed-${width}x${height}.png`) })
    await options.tap()
    await expect(options).toHaveAttribute('aria-expanded', 'true')
    await touchTarget(button(page, 'Enable sound'))
    await touchTarget(button(page, 'Fly silent'))
    if (width === 320 && height >= 480) {
      const sight = (await page.locator('.bore').boundingBox())!
      const bar = (await sound.boundingBox())!
      expect(bar.x > sight.x + sight.width || bar.y + bar.height < sight.y).toBe(true)
      await touchTarget(button(page, 'Skip lesson'))
    }
    await armed()
    expect(await states(page)).toEqual([])
    await page.screenshot({ path: info.outputPath(`expanded-${width}x${height}.png`) })
    if (width === 480) await button(page, 'Enable sound').tap()
    else await options.tap()
    await expect(options).toHaveAttribute('aria-expanded', 'false')
    await armed()
  }
  await expect(sound).toHaveAttribute('data-phase', 'enabled')
  await abort.tap()
  await expect(page.locator('.guidance')).toBeHidden()
  await expect(page.locator('.thrust')).toHaveText('0%')
  expect(await states(page)).toEqual(['running'])
})
