import { defineConfig } from '@playwright/test'
import { mesa, useMesa } from '../m8-device/software'

const baseURL = 'http://127.0.0.1:4186'

export default defineConfig({
  testDir: '.',
  testMatch: 'flight.pw.ts',
  workers: 1,
  retries: 0,
  timeout: 780_000,
  expect: { timeout: 30000 },
  reporter: 'list',
  use: {
    baseURL,
    channel: 'chrome',
    viewport: { width: 1280, height: 800 },
    actionTimeout: 20000,
    launchOptions: {
      args: useMesa
        ? mesa.args
        : ['--disable-webgpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
  },
  webServer: {
    cwd: process.cwd(),
    command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4186 --strictPort',
    url: baseURL,
  },
})
