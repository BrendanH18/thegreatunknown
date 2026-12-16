import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4187'
const gl = ['--enable-unsafe-swiftshader', '--disable-webgpu']
const gpu = [
  '--enable-unsafe-webgpu',
  '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader',
  '--enable-features=Vulkan',
  '--use-vulkan=swiftshader',
]

export default defineConfig({
  testDir: '.',
  testMatch: 'flight.ts',
  timeout: 180_000,
  workers: 1,
  reporter: 'list',
  expect: { timeout: 20_000 },
  use: { baseURL, screenshot: 'only-on-failure', actionTimeout: 20_000 },
  webServer: {
    cwd: process.cwd(),
    command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4187 --strictPort',
    url: baseURL,
  },
  projects: [
    {
      name: 'desktop',
      use: { viewport: { width: 1440, height: 900 }, launchOptions: { args: gl } },
    },
    {
      name: 'phone',
      use: {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        deviceScaleFactor: 2,
        launchOptions: { args: gl },
      },
    },
    {
      name: 'webgpu',
      use: { viewport: { width: 960, height: 600 }, launchOptions: { args: gpu } },
    },
  ],
})
