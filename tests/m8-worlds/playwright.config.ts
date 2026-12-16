import { defineConfig } from '@playwright/test'
import flight from '../m7-flight/playwright.config'

// Use the same production server, viewports and backend requests as the tour.
export default defineConfig({ ...flight, testMatch: 'terminator.ts' })
