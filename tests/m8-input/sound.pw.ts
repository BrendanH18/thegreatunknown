import { expect, test } from '@playwright/test'
import { flightStorage } from '../e2e/flightStorage'
import { button, flight, listen, states, touchTarget } from '../m6-sound/listen'

test('Fly silent survives a return visit without granting permission to play', async ({ page }) => {
  await listen(page)
  const sound = await flight(page)
  const speaker = button(page, 'Flying silently · Sound options')
  const enable = button(page, 'Enable sound')
  const ready = { timeout: 60000 }
  await button(page, 'Fly silent').press('Space')
  await expect(sound).toHaveAttribute('data-phase', 'silent')
  await page.reload()
  await expect(sound).toHaveAttribute('data-phase', 'silent', ready)
  await touchTarget(speaker)
  await expect(enable).toBeHidden()
  await button(page, 'Pause').tap()
  await touchTarget(speaker)
  await expect(enable).toBeHidden()
  // Pausing a fresh orbit starts the first save. Leaving before it commits
  // would exercise Recover instead of the ordinary Continue path below.
  await expect
    .poll(() => flightStorage(page, 'sol'), ready)
    .toMatchObject({ slot: { mode: 'sol', frame: 'earth' }, auto: null })
  await button(page, 'Resume').tap()
  expect(await states(page)).toEqual([])

  // A deliberate choice link offers sound again without clearing the
  // opt-out. The next normal flight is quiet until the pilot opts in.
  await page.goto('/play?mode=sol&sound=choice')
  await button(page, 'Continue Exploration · Earth').tap(ready)
  await expect(sound).toHaveAttribute('data-phase', 'fresh', ready)
  expect(await states(page)).toEqual([])
  await touchTarget(enable)
  await page.goto('/play?mode=sandbox')
  await expect(sound).toHaveAttribute('data-phase', 'silent', ready)
  await button(page, 'Settings').tap()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await settings.getByRole('slider', { name: 'Volume' }).press('ArrowLeft')
  expect(await states(page)).toEqual([])
  await enable.press('Enter')
  await expect(button(page, 'Mute sound')).toBeFocused()
  expect(await states(page)).toEqual(['running'])
  await page.reload()
  await expect(sound).toHaveAttribute('data-phase', 'fresh', ready)
  await touchTarget(enable)
  expect(await states(page)).toEqual([])
})

test('a held Space can stop sound but never start it after the action changes', async ({
  page,
}) => {
  await listen(page)
  await flight(page)
  await button(page, 'Settings').tap()
  const choice = page.getByRole('dialog', { name: 'Settings' }).locator('.flightAudio button')
  async function start() {
    await page.evaluate(() => {
      window.holdResume = true
      delete window.finishResume
    })
    await choice.press('Enter')
    await page.waitForFunction(() => !!window.finishResume)
    await expect(choice).toHaveText('Cancel')
    await page.evaluate(() => {
      window.holdResume = false
    })
  }
  await start()
  await page.keyboard.down('Space')
  await page.evaluate(() => window.finishResume!())
  await expect(choice).toHaveText('Mute sound')
  await page.keyboard.up('Space')
  await expect(choice).toHaveText('Enable sound')

  await start()
  await page.keyboard.down('Space')
  await page.evaluate(async () => {
    await window.devices[1]!.close()
    window.finishResume!()
  })
  await expect(choice).toHaveText('Retry sound')
  await page.keyboard.up('Space')
  await expect(choice).toHaveText('Retry sound')
  expect(await states(page)).toEqual(['closed', 'closed'])

  await page.keyboard.press('Space')
  await expect(choice).toHaveText('Mute sound')
  await page.keyboard.down('Space')
  await page.evaluate(() => window.devices[2]!.suspend())
  await expect(choice).toHaveText('Resume sound')
  await page.keyboard.up('Space')
  await expect(choice).toHaveText('Resume sound')
  expect(await states(page)).toEqual(['closed', 'closed', 'suspended'])
  await page.keyboard.press('Enter')
  await expect(choice).toHaveText('Mute sound')
})
