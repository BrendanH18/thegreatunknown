// Shared by the standalone probes. Each run needs a fresh OUT directory.
import { mkdir } from 'node:fs/promises'
import { env } from 'node:process'
import { chromium } from '@playwright/test'
import { preview } from 'vite'
import { previewHeaders } from '../../tools/server-policy.ts'

export const out = env.OUT
if (!out) throw Error('Set OUT to a fresh evidence folder')
await mkdir(out)

/** Serve the production build and close it and Chromium after the run. */
export async function probe(port, run, { gpu = false, outDir = 'dist' } = {}) {
  const server = await preview({
    configFile: false,
    build: { outDir },
    preview: { host: '127.0.0.1', port, strictPort: true, headers: previewHeaders },
  })
  try {
    const browser = await chromium.launch({
      args: [
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        ...(gpu
          ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader']
          : ['--disable-webgpu']),
      ],
    })
    try {
      await run(browser)
    } finally {
      await browser.close()
    }
  } finally {
    await server.close()
  }
}
