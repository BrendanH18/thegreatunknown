import { defineConfig } from '@playwright/test'
import pilot from '../m7-pilot/playwright.config'

export default defineConfig({
  ...pilot,
  testDir: '.',
  projects: [
    ...pilot.projects!,
    // Firefox supports a touch viewport without mobile viewport emulation.
    {
      name: 'firefox',
      use: {
        browserName: 'firefox',
        isMobile: false,
        // A cold hosted runner can block WebGL2 despite having a working
        // software renderer. Keep the release probe on Firefox's defaults.
        launchOptions:
          process.env.RUNNER_ENVIRONMENT === 'github-hosted'
            ? { firefoxUserPrefs: { 'webgl.force-enabled': true } }
            : {},
      },
    },
  ],
  use: {
    ...pilot.use,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    trace: 'retain-on-first-failure',
  },
})
