import { defineConfig } from '@playwright/test'
import moon from '../m6-moon/playwright.config'

// Reuse the Moon suite's single production server for the existing grip
// checks and the planner regressions. No development server is needed.
export default defineConfig({
  ...moon,
  testDir: '..',
  testMatch: ['**/m8-planner/*.pw.ts', '**/e2e/orbit-colour.spec.ts'],
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
})
