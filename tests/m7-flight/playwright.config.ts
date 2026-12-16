import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from '@playwright/test'

const hosted = process.env.M7_PREVIEW
if (hosted && !/^https:\/\/box-node-[a-f0-9]+-4173\.on\.boat\.dev\/?$/.test(hosted))
  throw Error('Expected the HTTPS Boat release origin')
const baseURL = hosted || 'http://127.0.0.1:4176'
if (!process.env.OUT) throw Error('Set OUT to a fresh evidence directory')
const outputDir = resolve(process.env.OUT, 'journey')
// Playwright clears its output directory before starting workers.
if (process.env.TEST_WORKER_INDEX === undefined && existsSync(outputDir))
  throw Error('Choose a fresh OUT for this flight')

export default defineConfig({
  testDir: '.',
  testMatch: 'journey.ts',
  outputDir,
  workers: 1,
  retries: 0,
  timeout: 8 * 60_000,
  reporter: 'list',
  use: { baseURL, actionTimeout: 20000, screenshot: 'only-on-failure' },
  webServer: hosted
    ? []
    : {
        cwd: process.cwd(),
        // Keep the installed server in Playwright's process group. A nested
        // package runner can detach it and leave the port open after teardown.
        command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4176',
        url: baseURL,
      },
  projects: [
    {
      name: 'desktop',
      use: {
        viewport: { width: 1280, height: 800 },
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
      name: 'phone',
      use: {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        reducedMotion: 'reduce',
        launchOptions: {
          args: ['--disable-webgpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
        },
      },
    },
  ],
})
