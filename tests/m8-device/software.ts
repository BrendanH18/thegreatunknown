import assert from 'node:assert/strict'
import type { Browser } from '@playwright/test'

// Optional second software renderer on Boat. Always identify the browser
// and verify the real renderer before recording this route.
export const useMesa = process.env.LIBGL_ALWAYS_SOFTWARE === '1'
export const mesa = {
  channel: 'chrome',
  args: [
    '--disable-webgpu',
    '--use-gl=angle',
    '--use-angle=gl',
    '--ignore-gpu-blocklist',
    '--ozone-platform=x11',
  ],
}

export async function verifyMesa(browser: Browser) {
  const session = await browser.newBrowserCDPSession()
  try {
    const { gpu } = await session.send('SystemInfo.getInfo')
    const renderer = gpu.auxAttributes?.glRenderer
    assert(typeof renderer === 'string' && /llvmpipe/i.test(renderer))
    console.log(renderer)
  } finally {
    await session.detach()
  }
}
