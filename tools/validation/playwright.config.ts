import { defineConfig } from '@playwright/test'

// Opt-in proof includes Firefox, which the standard CI image does not install.
export default defineConfig({
  testDir: '../../tests/e2e',
  testMatch: 'ephemeris.spec.ts',
  webServer: {
    command: 'pnpm run dev',
    cwd: '../..',
    url: 'http://127.0.0.1:5173',
  },
  workers: 1,
  reporter: 'list',
  projects: [
    { name: 'chrome', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
})
