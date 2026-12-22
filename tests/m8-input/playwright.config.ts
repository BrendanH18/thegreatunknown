import { defineConfig } from '@playwright/test'
import pilot from '../m7-pilot/playwright.config'

export default defineConfig({
  ...pilot,
  testDir: '.',
  projects: [
    ...pilot.projects!,
    // Firefox supports a touch viewport without mobile viewport emulation.
    { name: 'firefox', use: { browserName: 'firefox', isMobile: false } },
  ],
  use: {
    ...pilot.use,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    trace: 'retain-on-first-failure',
  },
})
