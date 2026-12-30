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
  // A narrow phone puts time warp on a second row. In landscape the
  // overhead display hangs from the right side of the cockpit.
  for (const [width, height] of [
    [768, 1024],
    [844, 390],
    [375, 812],
    [390, 844],
    [375, 667],
  ] as const) {
    await page.setViewportSize({ width, height })
    const invitation = (await lesson.boundingBox())!
    const bar = (await sound.boundingBox())!
    expect(bar.height).toBeLessThan(50)
    if (width < 470) {
      expect(bar.y).toBeGreaterThanOrEqual((await page.locator('.warp').boundingBox())!.y + 44)
      expect(bar.y + bar.height).toBeLessThan(invitation.y)
      expect(bar.y + bar.height).toBeLessThan(height / 4)
    } else {
      expect(bar.x).toBeGreaterThan(invitation.x + invitation.width)
      if (height < 510) expect(bar.y).toBeGreaterThan(height * 0.43)
    }
    await touchTarget(enable)
    await touchTarget(silent)
  }
  const initial = await sound.boundingBox()
  await button(page, 'Start lesson').tap()
  await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'scan')
  expect(await sound.boundingBox()).toEqual(initial)
  await touchTarget(button(page, 'Skip lesson'))
  await page.locator('.scan').tap()
  await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'collect')
  await expect(page.locator('.mission.feedback')).toBeVisible()
  expect(await sound.boundingBox()).toEqual(initial)
  await touchTarget(silent)
  await touchTarget(button(page, 'Skip lesson'))
  await enable.press('Tab')
  await expect(silent).toBeFocused()
  await expect(silent).toHaveCSS('outline-style', 'solid')
  await silent.press('Enter')
  await expect(sound.getByRole('status')).toHaveText('Flying silently')
  const speaker = button(page, 'Flying silently · Sound options')
  await expect(enable).toBeHidden()
  await touchTarget(speaker)
  // Reopening the speaker during the next reward must also clear Skip.
  await page.locator('.scan').tap()
  await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'orbit')
  await expect(page.locator('.mission.feedback')).toBeVisible()
  await speaker.press('Enter')
  expect((await sound.boundingBox())!.y).toBe(initial!.y)
  await touchTarget(enable)
  await touchTarget(button(page, 'Skip lesson'))
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1366, height: 768 })
  await touchTarget(speaker)
  const pause = (await button(page, 'Pause').boundingBox())!
  const icon = (await speaker.boundingBox())!
  expect(icon.x).toBeGreaterThanOrEqual(pause.x + pause.width)
  expect(Math.abs(icon.y - pause.y)).toBeLessThan(2)
  await speaker.press('Enter')
  await expect(enable).toBeFocused()
  await touchTarget(enable)
  await page.keyboard.press('Escape')
  await expect(speaker).toHaveAttribute('aria-expanded', 'false')
  await expect(enable).toBeHidden()
  await expect(page.locator('#space')).toBeFocused()
  expect(await states(page)).toEqual([])
})
