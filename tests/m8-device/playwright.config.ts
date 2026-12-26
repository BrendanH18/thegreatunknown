import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from '@playwright/test'
import { mesa, useMesa } from './software'
import { softwareGpu } from '../../tools/browser-probe'

const baseURL = 'http://127.0.0.1:4183'
if (!process.env.OUT) throw Error('Set OUT to a fresh evidence directory')
const outputDir = resolve(process.env.OUT, 'lab')
if (!process.env.TEST_WORKER_INDEX && existsSync(outputDir)) throw Error('Choose a fresh OUT')

export default defineConfig({
  testDir: '.',
  testMatch: 'flight.ts',
  outputDir,
  workers: 1,
  retries: 0,
  timeout: 240_000,
  reporter: 'list',
  expect: { timeout: 20_000 },
  use: { baseURL, actionTimeout: 30000, screenshot: 'only-on-failure' },
  webServer: {
    cwd: process.cwd(),
    command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4183',
    url: baseURL,
  },
  projects: [
    {
      name: 'desktop',
      grep: /submitted/,
      use: {
        viewport: { width: 1280, height: 800 },
        launchOptions: {
          args: softwareGpu,
        },
      },
    },
    {
      name: 'phone',
      grep: /manual/,
      use: {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        channel: useMesa ? mesa.channel : undefined,
        launchOptions: {
          args: useMesa
            ? mesa.args
            : ['--disable-webgpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
        },
      },
    },
  ],
})
