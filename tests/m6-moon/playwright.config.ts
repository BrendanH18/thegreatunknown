import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4198'
export default defineConfig({
  testDir: '.',
  workers: 1,
  retries: 0,
  reporter: 'list',
  timeout: 180_000,
  expect: { timeout: 30_000 },
  use: { baseURL, actionTimeout: 30_000, screenshot: 'only-on-failure' },
  webServer: {
    cwd: process.cwd(),
    command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4198 --strictPort',
    url: baseURL,
  },
  projects: [
    {
      name: 'flight',
      testMatch: 'flight.pw.ts',
      use: { browserName: 'webkit', viewport: { width: 900, height: 600 } },
    },
    { name: 'desktop', testMatch: 'draft.pw.ts', use: { viewport: { width: 1280, height: 800 } } },
    {
      name: 'phone',
      testMatch: 'draft.pw.ts',
      use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    },
  ],
})
