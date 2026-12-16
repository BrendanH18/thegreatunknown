import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4178'
const touch = { hasTouch: true, isMobile: true }

export default defineConfig({
  testDir: '.',
  testMatch: 'flight.ts',
  workers: 1,
  timeout: 240_000,
  reporter: 'list',
  use: { baseURL, screenshot: 'only-on-failure', actionTimeout: 15_000 },
  webServer: {
    cwd: process.cwd(),
    command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4178 --strictPort',
    url: baseURL,
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    {
      name: 'phone',
      use: { ...touch, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 },
    },
    { name: 'landscape', use: { ...touch, viewport: { width: 568, height: 320 } } },
  ],
})
