import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['{src,tests,tools}/**/*.{test,spec}.ts'],
    exclude: ['tests/e2e/**'],
  },
})
