import { expect, test, type Locator } from '@playwright/test'
import { open } from './lowDetail'
import { flightStorage } from './flightStorage'
import { touchViewport } from './touch'

const ready = { timeout: 60_000 }

test('a jump keeps the survey and dust collected immediately before departure', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await open(page, '/play?mode=sandbox')
  const button = (name: RegExp) => page.getByRole('button', { name })
  await button(/^Scan/).click()
  await button(/^Collect/).click()
  await page.keyboard.press('g')
  await page.locator('.results button[data-id="hyg/16496"]').click(ready)
  await button(/^Review jump$/).click()
  await button(/^Confirm jump$/).click()
  await expect
    .poll(async () => (await flightStorage(page, 'sandbox'))?.slot, ready)
    .toMatchObject({ system: 'hyg/16496', surveys: 1, samples: 1 })
})

for (const paused of [false, true]) {
  test.describe(paused ? 'Paused coast on a phone' : 'Running coast on desktop', () => {
    test.use(paused ? touchViewport(390, 844) : { viewport: { width: 1366, height: 768 } })

    test('cancelling jump review keeps the Moon transfer at 1× until the pilot raises the cap', async ({
      page,
    }) => {
      test.setTimeout(120_000)
      page.on('pageerror', (error) => {
        throw error
      })
      const press = (control: Locator) => (paused ? control.tap() : control.click())
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const map = async (name: RegExp) => {
        await press(button('Open map'))
        await press(page.locator('dialog.picker').getByRole('button', { name }))
      }
      const factor = page.locator('.factor')
      const guidance = page.locator('.guidance')
      const countdown = guidance.locator('.ignition')
      await open(page, '/play?mode=sandbox')
      await map(/^Autopilot/)
      await press(page.getByRole('radio', { name: 'Moon', exact: true }))
      await expect(button('Engage')).toBeEnabled(ready)
      await press(button('Engage'))
      await expect(factor).toHaveText('100000×', ready)
      if (paused) {
        await press(button('Pause'))
        await expect(factor).toHaveText('Paused')
      }

      await map(/^Galaxy/)
      const atlas = page.getByRole('dialog', { name: 'Galaxy atlas', exact: true })
      await expect(atlas.locator('.sampleBar span')).toContainText('local', ready)
      if (paused) await press(button('Filter list'))
      await atlas.getByRole('searchbox').fill('hyg/16496')
      await press(atlas.locator('.results button[data-id="hyg/16496"]'))
      await expect(atlas.locator('article [role=status]')).toContainText(
        paused ? 'Review resumes flight at 1×' : 'Review limits Autopilot to 1×',
      )
      await press(button('Review jump'))
      await expect(page.getByRole('dialog', { name: 'Jump to Ran?' })).toContainText('18000 kg')
      if (paused) await press(button('Cancel'))
      else await page.keyboard.press('Escape')
      await press(button('Return to flight'))

      await expect(guidance).toHaveAttribute('data-auto', 'coasting')
      await expect(guidance.locator('.program')).toContainText('Fly to Moon')
      await expect(factor).toHaveText('1×')
      const cap = page.locator('.warp small')
      await expect(cap).toBeVisible()
      await expect(cap).toHaveText('Max 1×')
      // Wait for the live clock to advance past the initial presentation.
      await expect(countdown).not.toHaveText(await countdown.innerText(), ready)
      await expect(factor).toHaveText('1×')
      await expect(page.locator('.mass')).toHaveText('18000 kg')
      if (paused) {
        await page.setViewportSize({ width: 320, height: 568 })
        const command = button('Disengage')
        await expect(command).toBeInViewport({ ratio: 1 })
        await expect(countdown).toBeInViewport({ ratio: 1 })
        expect(
          await command.evaluate((node) => {
            const label = document.createRange()
            label.selectNodeContents(node)
            return label.getBoundingClientRect().height
          }),
        ).toBeLessThan(24)
      }
      await expect(button('Decrease time warp')).toBeDisabled()
      await press(button('Increase time warp'))
      await expect(cap).toHaveText('Max 2×')
      await expect(factor).toHaveText('2×')
      await press(button('Disengage'))
      await expect(guidance).toBeHidden()
      await expect(factor).toBeVisible()
      await expect(factor).toHaveText('1×')
    })
  })
}
