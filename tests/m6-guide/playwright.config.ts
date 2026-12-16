import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4176'

export default defineConfig({
  testDir: '.',
  testMatch: 'guide.ts',
  workers: 1,
  retries: 0,
  timeout: 480_000,
  reporter: 'list',
  use: { baseURL, actionTimeout: 15000, screenshot: 'only-on-failure' },
  webServer: {
    cwd: process.cwd(),
    command: 'pnpm run preview --host 127.0.0.1 --port 4176 --strictPort',
    url: baseURL,
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 720 } } },
    {
      name: 'phone',
      use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    },
  ],
})
