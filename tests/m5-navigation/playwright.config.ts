import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4173'

export default defineConfig({
  testMatch: 'navigation.pw.ts',
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: { baseURL, screenshot: 'only-on-failure' },
  // Keep the installed Vite child in Playwright's process group for teardown.
  webServer: { command: 'node node_modules/vite/bin/vite.js preview', cwd: '../..', url: baseURL },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
})
