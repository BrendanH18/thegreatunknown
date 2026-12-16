import { defineConfig } from '@playwright/test'
import craft from '../m7-craft/playwright.config'

export default defineConfig({
  ...craft,
  testMatch: 'phone.pw.ts',
  projects: craft.projects!.filter((project) => project.name === 'phone'),
})
