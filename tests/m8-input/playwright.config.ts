import { defineConfig } from '@playwright/test'
import pilot from '../m7-pilot/playwright.config'

export default defineConfig({
  ...pilot,
  testDir: '.',
  use: { ...pilot.use, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
})
