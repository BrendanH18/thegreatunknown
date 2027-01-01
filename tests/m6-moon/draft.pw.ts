import { appendFileSync } from 'node:fs'
import { expect, test, type Locator } from '@playwright/test'

test('Moon course respects manual edits, cancelled drafts and existing burns', async ({
  page,
}, info) => {
  const touch = !!info.project.use.hasTouch
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const panel = page.getByRole('dialog', { name: 'Orbit planner' })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const press = (node: Locator) => (touch ? node.tap() : node.click())
  const use = (name: string) => press(button(name))
  const course = button('Moon course')
  const fill = button('Fill draft')
  const execute = panel.getByRole('button', { name: /execute next burn$/i })
  const time = panel.locator('[name=time]')
  const speed = panel.locator('[name=prograde]')
  const forecast = panel.locator('.forecast')
  const pick = panel.getByRole('combobox', { name: 'Planned burn' })
  const ref = async () =>
    Number(/T₀ ([\d.]+) s/.exec((await panel.locator('.epochNote').textContent())!)?.[1])
  async function chart() {
    await use('Maps')
    await press(page.getByRole('button', { name: /^Orbit/ }))
    await expect(panel.locator('.live')).toHaveText('Earth · Paused · Manual thrust 0%')
    await expect(forecast).toContainText('Forecast ready')
  }
  async function leave() {
    await use('Return to flight')
    await expect(panel).toBeHidden()
    await expect(page.locator('.guidance')).toBeHidden()
    await expect(page.locator('.mass')).toHaveText('18000 kg')
    await expect(page.locator('.factor')).toHaveText('1×')
  }
  async function capture(stage: string) {
    const data = await page.evaluate(() => {
      const editor = document.querySelector<HTMLElement>('.editor')
      return {
        build: document.documentElement.dataset.build,
        backend: document.querySelector('#space')?.getAttribute('data-backend'),
        viewport: [innerWidth, innerHeight, devicePixelRatio],
        overflow: editor ? editor.scrollWidth - editor.clientWidth : 0,
      }
    })
    appendFileSync(info.outputPath('draft.jsonl'), JSON.stringify({ stage, touch, ...data }) + '\n')
    await page.screenshot({ path: info.outputPath(stage + '.png') })
    expect(data.overflow).toBe(0)
  }
  async function review() {
    await expect(course).toHaveAttribute('aria-expanded', 'false')
    if (touch) await course.tap()
    else await course.press('Enter')
    await expect(course).toHaveAttribute('aria-expanded', 'true')
    await expect(panel.locator('.courseDetail')).toContainText('The second burn closes the gap.')
    await expect(panel.locator('.courseEpoch')).toContainText('21079830')
    for (const node of [course, fill]) {
      const rect = await node.boundingBox()
      expect(rect?.height).toBeGreaterThanOrEqual(44)
      expect(rect?.width).toBeGreaterThanOrEqual(44)
    }
  }
  async function populate() {
    await expect(fill).toBeEnabled()
    if (touch) await fill.tap()
    else await fill.press('Space')
    await expect(speed).toHaveValue('3128')
    expect(Number(await time.inputValue()) + (await ref())).toBe(21_079_830)
    expect(await time.evaluate((n) => n.scrollWidth - n.clientWidth)).toBeLessThan(3)
    await expect(button('Add burn')).toBeEnabled()
    await expect(execute).toBeDisabled()
    await expect(pick.locator('option')).toHaveCount(1)
    await expect(forecast).not.toContainText('burns covered')
  }

  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 90_000 })
  await chart()
  await expect(course).toBeHidden()
  await expect(button('Start lesson')).toBeVisible()
  await leave()
  await use('Select target')
  await use('Moon')
  await expect(page.locator('.choose .name')).toHaveText('Moon')
  await capture('flight')
  await chart()
  await expect(panel.locator('.course span')).toHaveText('Depart Earth')
  const epoch = await ref()
  await capture('paused')
  await review()
  await capture('offer')
  await speed.fill('13')
  await expect(fill).toBeDisabled()
  await use('Moon course')
  await review()
  await expect(fill).toBeDisabled()
  await expect(speed).toHaveValue('13')
  await use('Reset')
  await expect(speed).toHaveValue('0')
  await populate()
  await expect(button('Start lesson')).toBeVisible()
  await capture('filled')
  await speed.fill('3110')
  await review()
  await expect(fill).toBeDisabled()
  await expect(speed).toHaveValue('3110')
  await use('Reset')
  await expect(time).toHaveValue('60')
  await expect(speed).toHaveValue('0')
  await expect(button('Add burn')).toBeDisabled()
  expect(await ref()).toBe(epoch)
  await populate()
  await leave()

  // Closing the editor before Add burn discards even a filled draft.
  await expect(page.locator('.choose .name')).toHaveText('Moon')
  await chart()
  await expect(time).toHaveValue('60')
  await expect(speed).toHaveValue('0')
  await expect(execute).toBeDisabled()
  if (touch) await page.setViewportSize({ width: 844, height: 390 })
  await review()
  await fill.scrollIntoViewIfNeeded()
  await capture('reopened')
  await populate()
  await use('Add burn')
  await expect(forecast).toContainText('1 of 1 burns covered')
  await expect(execute).toBeEnabled()
  await expect(execute).toHaveAccessibleName('Coast at 1000× and execute next burn')
  await expect(button('Update burn')).toBeDisabled()
  await use('Moon course')
  await expect(fill).toBeHidden()
  await expect(panel.locator('.courseDetail')).toContainText('existing burn')
  await expect(speed).toHaveValue('3128')
  await use('+ New')
  await expect(fill).toBeHidden()
  await expect(pick.locator('option')).toHaveCount(2)
  await use('Clear all burns')
  await expect(execute).toBeDisabled()
  await expect(panel.locator('.course span')).toHaveText('Depart Earth')
  await expect(pick.locator('option')).toHaveCount(1)
  await leave()
  await expect(page.locator('.choose .name')).toHaveText('Moon')
  await capture('cancelled')
  expect(errors).toEqual([])
})
