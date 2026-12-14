import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4173'

export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  workers: 2,
  retries: 0,
  reporter: 'list',
  use: { baseURL, screenshot: 'only-on-failure', trace: 'retain-on-first-failure' },
  webServer: [
    { command: 'pnpm run dev', url: 'http://127.0.0.1:5173' },
    { command: 'pnpm run preview', url: baseURL },
  ],
  projects: [
    { name: 'http', testMatch: 'http.spec.ts' },
    { name: 'chromium', testIgnore: 'http.spec.ts', use: { browserName: 'chromium' } },
    {
      name: 'chrome',
      testIgnore: 'http.spec.ts',
      use: { browserName: 'chromium', channel: 'chrome' },
    },
    // Avoid concurrent WebKit starts on Boat's software graphics runner.
    { name: 'webkit', workers: 1, testIgnore: 'http.spec.ts', use: { browserName: 'webkit' } },
  ],
})
