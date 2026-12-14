import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4173'

export default defineConfig({
  testDir: '../../tests/e2e',
  testMatch: 'flight-profile.bench.ts',
  outputDir: '../../artifacts/w10/flight-profile/reports',
  workers: 1,
  timeout: 180000,
  reporter: 'list',
  use: { baseURL },
  webServer: { command: 'pnpm run preview --host 127.0.0.1', cwd: process.cwd(), url: baseURL },
  projects: [
    {
      name: 'gpu',
      use: {
        browserName: 'chromium',
        launchOptions: {
          args: [
            '--enable-unsafe-webgpu',
            '--enable-unsafe-swiftshader',
            '--use-angle=swiftshader',
            '--enable-features=Vulkan',
            '--use-vulkan=swiftshader',
          ],
        },
      },
    },
    {
      name: 'chromium',
      testMatch: 'flight-profile.*.ts',
      use: { browserName: 'chromium', launchOptions: { args: ['--disable-webgpu'] } },
    },
    { name: 'webkit', testMatch: 'flight-profile.*.ts', use: { browserName: 'webkit' } },
    {
      name: 'chrome',
      testMatch: 'flight-profile.manual.ts',
      use: { browserName: 'chromium', channel: 'chrome' },
    },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'edge', use: { browserName: 'chromium', channel: 'msedge' } },
  ],
})
