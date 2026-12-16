import { execFileSync } from 'node:child_process'
import { defineConfig, type Connect } from 'vite'
import { landingBuild } from './tools/landing-build.ts'
import { checkStaticBuild, isolationHeaders, previewHeaders } from './tools/server-policy.ts'

const contentTypes: Connect.NextHandleFunction = (request, response, next) => {
  if (request.url === '/v1.r32f') response.setHeader('Content-Type', 'application/octet-stream')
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
  worker: { format: 'es' },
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
    ...landingBuild(),
    {
      name: 'static-preview',
      configureServer(server) {
        server.middlewares.use(contentTypes)
      },
      configurePreviewServer(server) {
        checkStaticBuild('dist')
        // Vite answers a matching ETag before its static setHeaders hook.
        // Keep the same isolation policy on revalidated module workers.
        server.middlewares.use((_request, response, next) => {
          for (const [name, value] of Object.entries(previewHeaders))
            response.setHeader(name, value)
          next()
        })
        server.middlewares.use(contentTypes)
      },
    },
  ],
})
