import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4176'

export default defineConfig({
  testDir: '.',
  testMatch: 'flight.pw.ts',
  workers: 1,
  retries: 0,
  timeout: 240000,
  expect: { timeout: 15000 },
  reporter: 'list',
  use: { baseURL, actionTimeout: 20000, screenshot: 'only-on-failure' },
  webServer: {
    cwd: process.cwd(),
    command: 'node_modules/.bin/vite preview --host 127.0.0.1 --port 4176 --strictPort',
    url: baseURL,
  },
  projects: [
    {
      name: 'desktop',
      use: {
        viewport: { width: 1280, height: 800 },
        launchOptions: { args: ['--disable-webgpu'] },
      },
    },
    { name: 'webkit', use: { browserName: 'webkit', viewport: { width: 960, height: 600 } } },
    {
      name: 'phone',
      use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    },
  ],
})
