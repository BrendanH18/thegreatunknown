import { expect, test } from '@playwright/test'
import { button, flight, listen, states } from '../m6-sound/listen'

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
