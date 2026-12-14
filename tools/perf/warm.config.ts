import { defineConfig } from '@playwright/test'
import flights from './flight.config'

export default defineConfig({
  ...flights,
  outputDir: '../../artifacts/ops/warm-view-r3/loss',
  projects: flights
    .projects!.filter((project) => project.name === 'gpu' || project.name === 'chromium')
    .map((project) => ({
      ...project,
      testMatch: 'warm-loss.manual.ts',
      use: { ...project.use, channel: 'chromium', viewport: { width: 640, height: 410 } },
    })),
})
