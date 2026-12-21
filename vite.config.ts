import { execFileSync } from 'node:child_process'
import { defineConfig, type Connect } from 'vite'
import { landingBuild } from './tools/landing-build.ts'
import {
  checkStaticBuild,
  isolationHeaders,
  pagePath,
  previewHeaders,
} from './tools/server-policy.ts'

const contentTypes: Connect.NextHandleFunction = (request, response, next) => {
  const url = request.url ?? ''
  const path = url.split('?', 1)[0]!
  const query = url.slice(path.length)
  request.url = pagePath(path, new URLSearchParams(query)) + query
  if (request.url === '/v1.r32f') response.setHeader('Content-Type', 'application/octet-stream')
  if (path === '/sitemap.xml') response.setHeader('Content-Type', 'application/xml')
  if (/^\/licenses\/(?:three|rapier|sentry)\.txt(?:\?|$)/.test(request.url ?? '')) {
    response.setHeader('Content-Type', 'text/plain; charset=utf-8')
  }
  next()
}

function resolveBuildSha(): string {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  } catch {
    const envSha = (
      process.env.RAILWAY_GIT_COMMIT_SHA ??
      process.env.GITHUB_SHA ??
      process.env.VERCEL_GIT_COMMIT_SHA ??
      ''
    ).trim()
    return /^[0-9a-f]{40}$/i.test(envSha) ? envSha.toLowerCase() : '0'.repeat(40)
  }
}

export default defineConfig({
  appType: 'mpa',
  define: {
    __BUILD_SHA__: JSON.stringify(resolveBuildSha()),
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
