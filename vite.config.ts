import { execFileSync } from 'node:child_process'
import { defineConfig, type Connect } from 'vite'
import { releaseManifest } from './tools/host-manifest.ts'
import { checkStaticBuild, isolationHeaders, previewHeaders } from './tools/server-policy.ts'

const notices: Connect.NextHandleFunction = (request, response, next) => {
  if (/^\/licenses\/(?:three|rapier)\.txt(?:\?|$)/.test(request.url ?? '')) {
    response.setHeader('Content-Type', 'text/plain; charset=utf-8')
  }
  next()
}

export default defineConfig({
  appType: 'mpa',
  define: {
    __BUILD_SHA__: JSON.stringify(
      execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    ),
  },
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
    releaseManifest,
    {
      name: 'static-preview',
      configureServer(server) {
        server.middlewares.use(notices)
      },
      configurePreviewServer(server) {
        checkStaticBuild('dist')
        server.middlewares.use(notices)
      },
    },
  ],
})
