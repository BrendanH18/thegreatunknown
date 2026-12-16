import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4176'

export default defineConfig({
  testDir: '.',
  testMatch: 'telescope.pw.ts',
  workers: 1,
  timeout: 180000,
  expect: { timeout: 15000 },
  reporter: 'list',
  use: {
    baseURL,
    reducedMotion: 'reduce',
    actionTimeout: 20000,
    screenshot: 'only-on-failure',
    launchOptions: { args: ['--disable-webgpu'] },
  },
  webServer: {
    cwd: process.cwd(),
    command: 'node_modules/.bin/vite preview --host 127.0.0.1 --port 4176 --strictPort',
    url: baseURL,
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    {
      name: 'phone',
      use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    },
  ],
})
