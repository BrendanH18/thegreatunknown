import { expect, test } from '@playwright/test'
import { advance, installClock } from '../lunar/clock'
import { reachable } from '../m6-onboarding/view'
import { lowDetail } from './lowDetail'

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

test('the first burn compares live altitudes and keeps arming separate from editing', async ({
  page,
}) => {
  test.setTimeout(150_000)
  await lowDetail(page)
  await page.addInitScript(installClock)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const stage = (name: string) =>
    expect(page.locator('.lesson')).toHaveAttribute('data-stage', name, { timeout: 45_000 })
  await page.goto('/play')
  await button('Start tutorial').tap()
  await stage('scan')
  await page.locator('.scan').tap()
  await stage('scanning')
  await advance(page, 260)
  await stage('collect')
  await page.locator('.scan').tap()
  await stage('orbit')
  await page.keyboard.press('m')
  await stage('edit')
  await button('Use 10 m/s').tap()
  await stage('add')
  await reachable(button('Add burn'))
  await button('Add burn').tap()
  await stage('compare')

  const inset = chart.locator('.altitudeDetail')
  const execute = button('Execute next burn')
  await expect(chart.locator('.brief')).toBeFocused()
  await expect(inset.locator('.rise')).toContainText('+35.4 km predicted')
  await expect(inset.locator('.altitudeScale > span')).toHaveText(['Before', 'Preview'])
  await expect(inset.locator('strong')).toHaveText(['400.0', '435.4'])
  await expect(inset.locator('.limits span')).toHaveText(['395', '440'])
  const positions = await inset.locator('i').evaluateAll((tracks) =>
    tracks.map((track) => {
      const left = getComputedStyle(track, '::after').left
      return left.endsWith('%') ? parseFloat(left) / 100 : parseFloat(left) / track.clientWidth
    }),
  )
  expect(positions[0]).toBeCloseTo(5 / 45, 2)
  expect(positions[1]).toBeCloseTo(40.4 / 45, 2)
  await expect(chart.locator('.legend')).toContainText('Drag to adjust burn time')
  await expect(execute).toBeEnabled()
  await reachable(button('Review burn'))
  await button('Review burn').tap()
  await stage('consent')
  await page.keyboard.press('Enter')
  await stage('consent')
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [480, 320],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height })
    await button('Show control').tap()
    await expect(chart.locator('.model')).toBeFocused()
    await expect(inset).toBeInViewport({ ratio: 0.99 })
    await reachable(execute)
    await reachable(button('Return to flight'))
    await expect(chart.locator('.remove, .clearPlan').filter({ visible: true })).toHaveCount(0)
  }
  await button('Edit plan').tap()
  await expect(chart.locator('.pick select')).toBeFocused()
  await expect(button('Delete')).toBeVisible()
  await expect(button('Clear all burns')).toBeVisible()
  await chart.locator('[name=normal]').fill('1')
  await expect(inset).toBeHidden()
  await expect(execute).toBeDisabled()
  await button('Return to flight').tap()
  await expect(page.locator('.guidance')).toBeHidden()
  await expect(page.locator('.mass')).toHaveText('18000 kg')
})
