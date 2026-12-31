import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: '.', testMatch: /.*\.probe\.ts/, workers: 3, retries: 0, reporter: 'line', timeout: 420_000,
  outputDir: './out',
  use: { baseURL: 'http://127.0.0.1:4173', screenshot: 'only-on-failure', actionTimeout: 20_000 },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', workers: 1, use: { browserName: 'webkit' } },
  ],
})
