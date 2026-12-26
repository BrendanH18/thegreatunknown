import { defineConfig } from '@playwright/test'
import flights from './flight.config'

export default defineConfig({
  ...flights,
  outputDir: '../../artifacts/ops/warm-view-r3/response',
  projects: flights
    .projects!.filter((project) => ['gpu', 'chromium', 'webkit'].includes(project.name!))
    .map((project) => ({
      ...project,
      testMatch: 'warm-response.manual.ts',
      use: { ...project.use, viewport: { width: 640, height: 410 } },
    })),
})
