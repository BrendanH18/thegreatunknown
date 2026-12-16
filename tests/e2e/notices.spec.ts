import { expect, test } from '@playwright/test'

test('software notices are reachable and decoded correctly', async ({ page }) => {
  await page.goto('/?graphics')
  const notices = page.getByRole('navigation', { name: 'Software licenses' })
  const rapier = notices.getByRole('link', { name: 'Rapier' })
  await expect(rapier).toHaveAttribute('href', '/licenses/rapier.txt')
  await rapier.press('Enter')
  await expect(page).toHaveURL(/\/licenses\/rapier\.txt$/)
  const text = await page.locator('body').innerText()
  for (const credit of [
    'Apache License',
    'Copyright 2020 Dimforge EURL',
    'Copyright 2020 Sébastien Crozet',
    'base64-js 1.5.1',
    'tslib 2.4.1',
    'Khaled Mamou',
    'Unicode, Inc.',
    'https://raw.githubusercontent.com/dimforge/rapier/b716d375efc0201003f0cd9ef7168eee0b62c177/src/data/arena.rs',
  ]) {
    expect(text).toContain(credit)
  }
  expect(text).not.toContain('\uFFFD')
  await page.goto('/?graphics')
  await notices.getByRole('link', { name: 'Three.js' }).click()
  await expect(page).toHaveURL(/\/licenses\/three\.txt$/)
  await expect(page.locator('body')).toContainText('Copyright © 2010-2026 three.js authors')
})
