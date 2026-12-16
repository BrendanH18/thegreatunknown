import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4192'
const touch = { hasTouch: true, isMobile: true }

export default defineConfig({
  testMatch: '*.pw.ts',
  workers: 1,
  timeout: 240_000,
  expect: { timeout: 20_000 },
  use: { baseURL, actionTimeout: 30_000, screenshot: 'only-on-failure' },
  webServer: {
    cwd: process.cwd(),
    command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4192 --strictPort',
    url: baseURL,
  },
  projects: [
    { name: 'short', use: { ...touch, viewport: { width: 480, height: 320 } } },
    { name: 'landscape', use: { ...touch, viewport: { width: 568, height: 320 } } },
    { name: 'portrait', use: { ...touch, viewport: { width: 390, height: 844 } } },
    // Full-resolution High on software WebGL takes several minutes for
    // seven live/mask pairs. Keep the per-action and assertion limits.
    { name: 'desktop', timeout: 720_000, use: { viewport: { width: 1280, height: 800 } } },
  ],
})
