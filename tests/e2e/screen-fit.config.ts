import { defineConfig } from '@playwright/test'
import base from '../../tools/perf/flight.config'

export default defineConfig({
  ...base,
  testDir: '.',
  outputDir: '../../artifacts/ops/screen-fit/traces',
  projects: base
    .projects!.filter(({ name }) => name === 'gpu' || name === 'chromium' || name === 'webkit')
    .map((project) => ({ ...project, testMatch: 'screen-fit.spec.ts' })),
})
