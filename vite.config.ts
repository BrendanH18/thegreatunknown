import { defineConfig } from 'vite'
import { checkStaticBuild, isolationHeaders, previewHeaders } from './tools/server-policy.ts'

export default defineConfig({
  appType: 'mpa',
  build: { outDir: 'dist' },
  server: {
    host: '127.0.0.1',
    strictPort: true,
    headers: isolationHeaders,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: true,
    cors: false,
    allowedHosts: ['.on.boat.dev'],
    headers: previewHeaders,
  },
  plugins: [
    {
      name: 'static-preview',
      configurePreviewServer() {
        checkStaticBuild('dist')
      },
    },
  ],
})
