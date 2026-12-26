import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:5198'
export default defineConfig({
  testDir: '.',
  testMatch: ['panel.pw.ts', 'expedition.pw.ts', 'entry.pw.ts'],
  workers: 1,
  webServer: {
    cwd: process.cwd(),
    command: 'node_modules/.bin/vite --host 127.0.0.1 --port 5198',
    url: baseURL,
  },
  use: { baseURL, hasTouch: true, actionTimeout: 5000 },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
})
