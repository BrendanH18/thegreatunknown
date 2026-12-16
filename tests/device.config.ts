import { defineConfig } from '@playwright/test'

// CI uses this matrix for the two engines outside the ordinary Playwright run.
export default defineConfig({
  testDir: './e2e',
  testMatch: 'device*.spec.ts',
  workers: 2,
  reporter: 'list',
  use: { hasTouch: true, screenshot: 'only-on-failure' },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', isMobile: true } },
    { name: 'chrome', use: { browserName: 'chromium', channel: 'chrome', isMobile: true } },
    { name: 'webkit', use: { browserName: 'webkit', isMobile: true } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'edge', use: { browserName: 'chromium', channel: 'msedge', isMobile: true } },
  ],
})
