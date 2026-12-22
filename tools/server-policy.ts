import { lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Keep the information document script-free. Both launch pages can check
// for guest slots, and only a configured origin gets a pilot-selection key.
export function homePage(html: string, selection?: string) {
  const account = selection ? ' data-selection="' + selection + '"' : ''
  return html.replace(
    '</head>',
    '<script defer src="/home-session.js"' + account + '></script></head>',
  )
}

// Keep the existing graphics, sound and device-test links usable. Marketing
// parameters on the public root should never boot the flight simulation.
export function pagePath(path: string, query: URLSearchParams, legacy = false) {
  if (path === '/play') return '/index.html'
  if (path !== '/') return path
  return legacy || query.has('selftest') || query.has('graphics') || query.get('sound') === 'check'
    ? '/index.html'
    : '/about.html'
}

export const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
} as const

// The engine needs WASM and inline instrument styles, never executable inline scripts.
export const previewHeaders = {
  ...isolationHeaders,
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
} as const

// The build is immutable during preview. Refuse links before Vite serves the tree.
export function checkStaticBuild(directory: string): void {
  if (!lstatSync(directory).isDirectory()) throw new Error('Expected a static build directory')
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      checkStaticBuild(join(directory, entry.name))
    } else if (!entry.isFile() || lstatSync(join(directory, entry.name)).nlink !== 1) {
      throw new Error(`Non-static entry in build: ${entry.name}`)
    }
  }
}
