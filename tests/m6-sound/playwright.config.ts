import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4175'
export default defineConfig({
  testDir: '.',
  testMatch: '*.pw.ts',
  workers: 1,
  retries: 0,
  timeout: 180000,
  expect: { timeout: 10000 },
  reporter: 'list',
  webServer: {
    cwd: process.cwd(),
    command: 'pnpm run preview --host 127.0.0.1 --port 4175',
    url: baseURL,
  },
  use: {
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    actionTimeout: 15000,
    screenshot: 'only-on-failure',
  },
  projects: [
    // Use xvfb-run on Boat. A headed browser gives the other tab real focus.
    { name: 'chromium', use: { browserName: 'chromium', headless: false } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
})
