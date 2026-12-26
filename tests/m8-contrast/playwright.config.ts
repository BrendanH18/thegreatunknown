import { defineConfig } from '@playwright/test'
import hud from '../m8-hud/playwright.config'

export default defineConfig({
  ...hud,
  projects: hud.projects!.filter(({ name }) => name === 'landscape' || name === 'desktop'),
})
