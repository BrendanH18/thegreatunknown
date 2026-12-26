import { defineConfig } from '@playwright/test'
import deck from '../port-deck/playwright.config'

export default defineConfig({
  testDir: '.',
  testMatch: 'patches.pw.ts',
  use: { viewport: { width: 1100, height: 818 } },
  projects: deck.projects!,
})
