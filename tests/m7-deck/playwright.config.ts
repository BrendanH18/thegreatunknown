import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4187'
const touch = { hasTouch: true, isMobile: true }
export default defineConfig({
  testDir: '.',
  testMatch: 'deck.ts',
  workers: 1,
  retries: 0,
  timeout: 240_000,
  reporter: 'list',
  use: { baseURL, screenshot: 'only-on-failure', actionTimeout: 20000 },
  webServer: {
    cwd: process.cwd(),
    command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4187 --strictPort',
    url: baseURL,
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    {
      name: 'phone',
      use: { ...touch, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 },
    },
    { name: 'landscape', use: { ...touch, viewport: { width: 568, height: 320 } } },
    { name: 'webkit', use: { browserName: 'webkit', viewport: { width: 1280, height: 800 } } },
  ],
})
