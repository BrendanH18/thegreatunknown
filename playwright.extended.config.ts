import { defineConfig } from '@playwright/test'
import current from './playwright.config'

// Exercise the full journeys in the two browsers that CI uses for device
// checks. Keep the ordinary run and its one HTTP project unchanged.
export default defineConfig({
  ...current,
  workers: 1,
  projects: [
    { name: 'firefox', testIgnore: 'http.spec.ts', use: { browserName: 'firefox' } },
    {
      name: 'edge',
      testIgnore: 'http.spec.ts',
      use: { browserName: 'chromium', channel: 'msedge' },
    },
  ],
})
