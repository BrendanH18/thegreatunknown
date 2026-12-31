import { expect, test, type Page } from '@playwright/test'
import { touchViewport } from './touch'
import type { AutopilotHud } from '../../tools/autopilot-hud/fixture'

declare global {
  interface Window {
    autopilotHud: AutopilotHud
  }
}

const url = 'http://127.0.0.1:5173/tools/autopilot-hud/'
const fixture = (page: Page) => page.evaluate(() => window.autopilotHud.actions.splice(0))
const disengage = { type: 'disengage' }
const abort = { type: 'abortBurn' }
const panel = { type: 'panel', panel: 'autopilot' }

async function open(page: Page) {
  await page.goto(url)
  await page.waitForFunction(() => window.autopilotHud)
}

test.describe('desktop', () => {
  test.use({ viewport: { width: 1366, height: 768 } })

  test('guided steering never selects a manual hold or defaults Enter to a takeover', async ({
    page,
  }) => {
    await open(page)
    await page.locator('.controls').click()
    const holds = page.getByRole('button', { name: 'Heading holds' })
    const dialog = page.getByRole('dialog', { name: 'Heading holds' })
    const state = page.locator('.state small:last-child')
    await page.evaluate(() => {
      window.autopilotHud.alignWithoutTarget()
      window.autopilotHud.burn('burning')
    })
    await expect(state).toHaveText('Guided')
    await holds.press('Enter')
    await expect(dialog).toHaveAccessibleDescription('Choosing a hold cancels the burn.')
    await expect(dialog.getByText('Face target')).toBeDisabled()
    await expect(dialog.locator('[aria-current]')).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(dialog).toBeHidden()
    expect(await fixture(page)).toEqual([])

    await page.evaluate(() => {
      window.autopilotHud.burn(null)
      window.autopilotHud.engage('steering')
    })
    await expect(state).toHaveText('Auto')
    await holds.press('Enter')
    await expect(dialog).toHaveAccessibleDescription('Choosing a hold disengages Autopilot.')
    await expect(dialog.locator('[aria-current]')).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(dialog.getByText('Manual · free rotation')).toBeFocused()
    await page.keyboard.press('Enter')
    expect(await fixture(page)).toEqual([{ type: 'hold', hold: 'manual' }])
  })

  test('the HUD and the Maps menu both open the autopilot', async ({ page }) => {
    await open(page)
    const button = page.locator('.openAutopilot')
    await expect(button).toHaveAccessibleName('Autopilot')
    await expect(button).toHaveAttribute('title', 'Autopilot (Y)')
    await expect(button).toHaveAttribute('aria-haspopup', 'dialog')
    await button.click()
    expect(await fixture(page)).toEqual([panel])
    await page.getByRole('button', { name: 'Maps' }).press('Enter')
    const choices = page.locator('.choices button')
    await expect(choices).toHaveText(['OrbitM', 'SystemN', 'GalaxyG', 'AutopilotY'])
    await page.keyboard.press('a')
    await expect(choices.nth(3)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await fixture(page)).toEqual([panel])
    // Too narrow for the button beside warp. The menu still has it.
    for (const width of [1199, 1100]) {
      await page.setViewportSize({ width, height: 768 })
      await expect(button).toBeHidden()
    }
    await page.setViewportSize({ width: 1280, height: 768 })
    await expect(button).toBeVisible()
    await expect(button.locator('span')).toBeHidden()
  })

  test('the engaged program fills the guidance box and only its heading is live', async ({
    page,
  }) => {
    await open(page)
    const box = page.getByRole('group', { name: 'Autopilot' })
    const status = page.locator('.guidance [role=status]')
    const waiting = page.locator('.saveWait')
    await expect(page.locator('.guidance')).toBeHidden()
    await page.evaluate(() => window.autopilotHud.engage('planning'))
    await expect(box).toBeVisible()
    await expect(status).toHaveText('Fly to Moon · Capture at Moon · planning')
    await expect(waiting).toBeHidden()
    await expect(box.locator('div:visible')).toHaveText(['Next eventPlanning…', 'Warp1×'])
    // Still at 1×, the pilot can already cap the coast to come.
    await expect(page.locator('.slower')).toBeEnabled()
    await page.evaluate(() =>
      window.autopilotHud.engage('coasting', 'Capture at Moon', 1000 + 2 * 86400 + 3725),
    )
    await page.evaluate(() => window.autopilotHud.advance(0, 10000))
    await expect(box.locator('div:visible')).toHaveText(['Next eventT− 2 d 01:02:05', 'Warp10000×'])
    await expect(waiting).toBeHidden()
    await expect(box.locator('[aria-live], [role=status]')).toHaveCount(1)
    // A ticking countdown rewrites its own figure and nothing else.
    const changed = await page.evaluate(async () => {
      const box = document.querySelector('.guidance')!
      const countdown = box.querySelector('.ignition')!
      const seen = new Set<string>()
      const watch = new MutationObserver((records) => {
        for (const { target } of records)
          seen.add(countdown.contains(target) ? 'countdown' : target.parentElement!.outerHTML)
      })
      watch.observe(box, { subtree: true, childList: true, characterData: true, attributes: true })
      for (let i = 0; i < 5; i++) {
        window.autopilotHud.advance(1)
        await new Promise((done) => setTimeout(done, 120))
      }
      while (!countdown.textContent.endsWith('01:02:00')) await new Promise(requestAnimationFrame)
      await new Promise((done) => setTimeout(done))
      const ticking = [...seen]
      seen.clear()
      for (let i = 0; i < 5; i++) {
        window.autopilotHud.advance(0)
        await new Promise((done) => setTimeout(done, 120))
      }
      await new Promise((done) => setTimeout(done))
      watch.disconnect()
      return { ticking, idle: [...seen] }
    })
    expect(changed).toEqual({ ticking: ['countdown'], idle: [] })
    await page.evaluate(() => window.autopilotHud.engage('burning'))
    await page.evaluate(() => window.autopilotHud.burn('aligning'))
    await expect(status).toHaveText('Fly to Moon · Capture at Moon · aligning')
    await expect(waiting).toBeVisible()
    await expect(page.locator('.scan')).toHaveAccessibleDescription(/Autosave paused/)
    await expect(box.locator('div:visible small')).toHaveText([
      'Ignition',
      'Duration',
      'Off axis',
      'Δv left',
    ])
    await page.evaluate(() => {
      window.autopilotHud.burn(null)
      window.autopilotHud.engage('steering', 'Descend to 50 m')
    })
    await expect(status).toHaveText('Fly to Moon · Descend to 50 m · Braking')
    await expect(waiting).toBeVisible()
    await expect(box.locator('div:visible')).toHaveText([
      'Clearance15.2 km',
      'Vertical-142.7 m/s',
      'Lateral1.634 km/s',
    ])
    await page.evaluate(() => window.autopilotHud.disengage())
    await expect(page.locator('.guidance')).toBeHidden()
    await expect(waiting).toBeHidden()
  })
})

test.describe('phone', () => {
  test.use(touchViewport(390, 844))

  test('the short phone hold menu keeps live readings and Disengage clear', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 480 })
    await open(page)
    await page.locator('.controls').tap()
    await page.evaluate(() => {
      window.autopilotHud.engage('coasting', 'Capture at Moon', 177525)
      window.autopilotHud.advance(0, 10000)
    })
    await page.getByRole('button', { name: 'Heading holds' }).tap()
    const dialog = page.getByRole('dialog', { name: 'Heading holds' })
    const box = dialog.locator('.guidance')
    const command = dialog.getByRole('button', { name: 'Disengage' })
    for (const phase of ['coasting', 'burning', 'steering'] as const) {
      if (phase !== 'coasting')
        await page.evaluate((phase) => {
          window.autopilotHud.engage(phase)
          window.autopilotHud.burn(phase === 'burning' ? 'aligning' : null)
        }, phase)
      const readings = box.locator('div:visible')
      await expect(readings).toHaveCount(phase === 'coasting' ? 2 : phase === 'burning' ? 4 : 3)
      await expect(command).toBeInViewport({ ratio: 1 })
      await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
      await page.screenshot({ path: test.info().outputPath('holds-' + phase + '.png') })
      expect(
        await readings.evaluateAll((cells) =>
          cells.filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent),
        ),
      ).toEqual([])
    }
    await command.tap()
    expect(await fixture(page)).toEqual([disengage])
  })

  test('Disengage and Abort burn each send their own command once', async ({ page }) => {
    await open(page)
    const command = page.locator('.guidance .abort')
    await page.evaluate(() => window.autopilotHud.engage('coasting', 'Capture at Moon', 5000))
    await expect(page.getByRole('button', { name: 'Disengage', exact: true })).toBeVisible()
    await expect(page.locator('.openAutopilot')).toBeHidden()
    for (const activate of [
      () => command.press('Enter'),
      () => command.press('Space'),
      () => command.click(),
      () => command.tap(),
    ]) {
      await activate()
      expect(await fixture(page)).toEqual([disengage])
    }
    await expect(page.locator('#space')).toBeFocused()
    // A press held across a change of command commits neither.
    await command.focus()
    await page.keyboard.down('Space')
    await page.evaluate(() => {
      window.autopilotHud.disengage()
      window.autopilotHud.burn('waiting')
    })
    await expect(page.getByRole('button', { name: 'Abort burn', exact: true })).toBeVisible()
    await expect(page.locator('.saveWait')).toBeHidden()
    await page.keyboard.up('Space')
    expect(await fixture(page)).toEqual([])
    await command.tap()
    expect(await fixture(page)).toEqual([abort])
    // Engaging over a manual burn takes the button over.
    await page.evaluate(() => window.autopilotHud.engage('burning'))
    await expect(page.locator('.guidance .phase')).toHaveText(
      'Fly to Moon · Capture at Moon · waiting',
    )
    await expect(page.locator('.saveWait')).toBeInViewport({ ratio: 1 })
    await page.getByRole('button', { name: 'Maps' }).tap()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Disengage', exact: true }).tap()
    expect(await fixture(page)).toEqual([disengage])
    // The burn ends and the program goes on: the box and the menu stay.
    await page.evaluate(() => {
      window.autopilotHud.burn(null)
      window.autopilotHud.engage('coasting', 'Arrive at Moon', 9000)
    })
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('.phase')).toHaveText('Fly to Moon · Arrive at Moon · coasting')
    await expect(page.locator('.saveWait')).toBeHidden()
    await page.evaluate(() => window.autopilotHud.disengage())
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('#space')).toBeFocused()
  })

  test('Disengage stays inside its button border at 360x640 with entry and replay lesson active', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.addInitScript(() => {
      localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify({ scale: 0.5 }))
    })
    await page.goto('/play?mode=sol')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30_000 })
    await page.locator('.lessonSkip').tap()
    const silent = page.getByRole('button', { name: /Fly silent/i })
    if (await silent.isVisible().catch(() => false)) await silent.tap()
    const maps = page.getByRole('button', { name: 'Maps', exact: true })
    await expect(maps).toBeVisible()
    await expect(maps.locator('span')).toHaveText('Maps')
    await maps.tap()
    await page.getByRole('button', { name: /^Autopilot/ }).tap()
    const dialog = page.locator('.tgu-autopilot[open]')
    await expect(dialog).toBeVisible()
    await dialog.locator('.places .chip', { hasText: 'Moon' }).first().tap()
    const engage = dialog.locator('.engage')
    await expect(engage).toBeEnabled({ timeout: 20_000 })
    await engage.tap()
    const command = page.locator('.guidance .abort')
    await expect(command).toBeVisible()
    await expect(page.locator('.tgu.with-entry')).toBeVisible()
    const fits = await command.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const range = document.createRange()
      range.selectNodeContents(el)
      const text = range.getBoundingClientRect()
      return (
        text.left >= box.left - 1 && text.right <= box.right + 1 && box.right <= window.innerWidth
      )
    })
    expect(fits).toBe(true)
  })
})
