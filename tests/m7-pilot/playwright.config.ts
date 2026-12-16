import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4178'
export default defineConfig({
  testDir: '.',
  testMatch: '*.pw.ts',
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  webServer: {
    cwd: process.cwd(),
    // The parent runs under sfw pnpm exec. Keep the installed Vite child
    // in Playwright's process group so teardown closes the listener.
    command: 'node_modules/.bin/vite preview --host 127.0.0.1 --port 4178',
    url: baseURL,
  },
  use: {
    baseURL,
    viewport: { width: 1024, height: 640 },
    actionTimeout: 20_000,
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
})
