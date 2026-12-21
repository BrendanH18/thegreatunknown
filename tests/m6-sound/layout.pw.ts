import { expect, test } from '@playwright/test'
import { button, flight, listen, states, touchTarget } from './listen'

test('sound follows the toolbar while the cockpit invitation clears the instruments', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await listen(page)
  const sound = await flight(page)
  const lesson = page.locator('.tgu .lesson[data-stage=offer]')
  const chase = (await lesson.boundingBox())!
  const enable = button(page, 'Enable sound')
  const silent = button(page, 'Fly silent')

  for (const camera of ['chase', 'cockpit']) {
    if (camera === 'cockpit') await page.keyboard.press('v')
    await expect(page.locator('.cycleView span')).toHaveText(camera)
    const tools = (await page.getByRole('navigation', { name: 'Flight tools' }).boundingBox())!
    const bar = (await sound.boundingBox())!
    const gap = bar.y - (tools.y + tools.height)
    expect(gap).toBeGreaterThanOrEqual(0)
    expect(gap).toBeLessThan(12)
    expect(Math.abs(bar.x + bar.width - (tools.x + tools.width))).toBeLessThan(2)
    expect(bar.height).toBeLessThan(50)
    for (const control of [
      enable,
      silent,
      button(page, 'Start lesson'),
      button(page, 'Skip lesson'),
    ])
      await touchTarget(control)
  }
  const cockpit = (await lesson.boundingBox())!
  expect(cockpit.width).toBeLessThan(chase.width)
  // At this aspect the overhead display starts just beyond one third of the screen.
  expect(cockpit.x + cockpit.width).toBeLessThan(1366 / 3)
  await page.setViewportSize({ width: 390, height: 844 })
  const invitation = (await lesson.boundingBox())!
  const phone = (await sound.boundingBox())!
  expect(phone.height).toBeLessThan(50)
  expect(phone.y).toBeGreaterThan(invitation.y + invitation.height)
  expect(phone.y + phone.height).toBeLessThan(844 / 4)
  await touchTarget(enable)
  await touchTarget(silent)
  await enable.press('Tab')
  await expect(silent).toBeFocused()
  await expect(silent).toHaveCSS('outline-style', 'solid')
  await silent.press('Enter')
  await expect(sound.getByRole('status')).toHaveText('Flying silently')
  await touchTarget(enable)
  expect(await states(page)).toEqual([])
})
