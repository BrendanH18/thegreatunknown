import { lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
} as const

// The build is immutable during preview. Refuse links before Vite serves the tree.
export function checkStaticBuild(directory: string): void {
  if (!lstatSync(directory).isDirectory()) throw new Error('Expected a static build directory')
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      checkStaticBuild(join(directory, entry.name))
    } else if (!entry.isFile()) {
      throw new Error(`Non-static entry in build: ${entry.name}`)
    }
  }
}
