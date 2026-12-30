import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { lowDetail } from '../e2e/lowDetail'
import { resume } from '../e2e/resumeGuest'
import { advance, installClock } from '../lunar/clock'
import { snap } from './view'

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

test('a pilot can fast-forward on a phone, pause and take over without losing control', async ({
  page,
}) => {
  const record = JSON.parse(
    readFileSync('tasks/ops/gameplay-repair/G16/evidence/high-orbit.json', 'utf8'),
  ) as FlightRecord
  await lowDetail(page)
  await page.addInitScript(installClock)
  await resume(page, record)
  await page.getByRole('button', { name: 'Fly silent' }).tap()
  await page.keyboard.press('y')
  await page.getByRole('radio', { name: 'Saturn', exact: true }).check()
  const panel = page.getByRole('dialog', { name: 'Autopilot' })
  await expect(panel.locator('.engage')).toBeEnabled({ timeout: 60_000 })
  await panel.locator('.engage').tap()
  const faster = page.getByRole('button', { name: 'Fast-forward transfer coasts' })
  const slower = page.getByRole('button', { name: 'Cancel fast coasts' })
  const factor = page.locator('.factor')
  await advance(page, 40_000, '.faster[aria-label="Fast-forward transfer coasts"]')
  await expect(faster).toBeInViewport({ ratio: 1 })
  await expect(factor).toHaveText('100000×')
  await snap(page, 'offer')
  // The initial coast lasts about 55 simulated days. Even at the
  // 96-step ceiling, keep this whole check clear of its braking zone.
  await faster.tap()
  await advance(page, 4)
  await expect(factor).toHaveText('Fast')
  await expect(slower).toBeInViewport({ ratio: 1 })
  await snap(page, 'fast')
  await page.getByRole('button', { name: 'Pause', exact: true }).tap()
  await expect(factor).toHaveText('Paused')
  await page.getByRole('button', { name: 'Resume', exact: true }).tap()
  await advance(page, 4)
  await slower.tap()
  await advance(page, 20)
  await expect(factor).toHaveText('100000×')
  await page.keyboard.press(']')
  await advance(page, 4)
  await expect(factor).toHaveText('Fast')
  await page.setViewportSize({ width: 1152, height: 736 })
  await advance(page, 4)
  await snap(page, 'desktop')
  await page.keyboard.down('a')
  await advance(page, 10)
  await page.keyboard.up('a')
  await expect(page.locator('.guidance')).toBeHidden()
  await expect(factor).toHaveText('1×')
})
