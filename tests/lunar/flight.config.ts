import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4196'
export default defineConfig({
  testDir: '.',
  testMatch: 'transfer.manual.ts',
  outputDir: '../../artifacts/ops/lunar-proof/flights',
  workers: 1,
  timeout: 1200_000,
  retries: 0,
  expect: { timeout: 30_000 },
  use: { baseURL, viewport: { width: 820, height: 510 }, screenshot: 'only-on-failure' },
  webServer: {
    command: 'pnpm run preview --host 127.0.0.1 --port 4196 --strictPort',
    cwd: process.cwd(),
    url: baseURL,
  },
  projects: [
    { name: 'webkit', use: { browserName: 'webkit' } },
    { name: 'chromium', use: { browserName: 'chromium' } },
  ],
})
