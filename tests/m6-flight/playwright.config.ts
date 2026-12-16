import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from '@playwright/test'

const hosted = process.env.M6_PREVIEW
if (hosted && !/^https:\/\/box-node-[a-f0-9]+-4173\.on\.boat\.dev\/?$/.test(hosted))
  throw Error('Expected the HTTPS Boat release origin')
const baseURL = hosted || 'http://127.0.0.1:4175'
// Playwright cleans its output directory on startup. Preserve earlier runs.
const outputDir = process.env.OUT && resolve(process.env.OUT, 'journey')
if (outputDir && process.env.TEST_WORKER_INDEX === undefined && existsSync(outputDir))
  throw Error('Choose a fresh OUT for this flight')

export default defineConfig({
  testDir: '.',
  testMatch: 'journey.ts',
  ...(outputDir ? { outputDir } : {}),
  workers: 1,
  retries: 0,
  timeout: 12 * 60_000,
  reporter: 'list',
  use: { baseURL, actionTimeout: 15000, screenshot: 'only-on-failure' },
  webServer: hosted
    ? []
    : {
        cwd: process.cwd(),
        command: 'pnpm run preview --host 127.0.0.1 --port 4175',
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
