import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4173'

export default defineConfig({
  testMatch: 'field.pw.ts',
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: { baseURL, actionTimeout: 15_000, screenshot: 'only-on-failure' },
  webServer: [
    { cwd: '../..', command: 'node node_modules/vite/bin/vite.js preview', url: baseURL },
    {
      cwd: '../..',
      command: 'node node_modules/vite/bin/vite.js',
      url: 'http://127.0.0.1:5173',
    },
  ],
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 720 } } },
    {
      name: 'phone',
      use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    },
  ],
})
