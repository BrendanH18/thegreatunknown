import { expect, it, vi } from 'vitest'
import type { PackedImage } from '../contracts'
import * as encoded from './encoded'

it('transfers only the requested mip buffers, byte-identical to the normal decode', async () => {
  // Keep the real gzip, south-first conversion, mip filters and worker
  // entry point. Stand in for the pinned file with non-uniform test rows.
  const bytes = new Uint8Array(4096 * 2048)
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 13 + (i >> 9) * 17) & 255
  const gzip = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))
  const input = new Uint8Array(await new Response(gzip).arrayBuffer())
  const read = vi.spyOn(encoded, 'encodedMap').mockResolvedValue(input)
  const postMessage = vi.fn<(image: PackedImage, buffers: ArrayBuffer[]) => void>()
  const scope = { postMessage, onmessage: vi.fn() }
  vi.stubGlobal('self', scope)
  try {
    await vi.importActual('./decode.worker.ts')
    const layer = 'lights-4096'
    await scope.onmessage({ data: layer })
    await scope.onmessage({ data: { layer, bytes: input, resolution: 'mip-tail' } })
    expect(read).toHaveBeenNthCalledWith(2, layer, input)
    const [full, baseBuffers] = postMessage.mock.calls[0]!
    const [tail, buffers] = postMessage.mock.calls[1]!
    expect(tail).toMatchObject({ width: 1024, height: 512, format: 'r8' })
    expect(baseBuffers.reduce((n, b) => n + b.byteLength, 0)).toBe(11184811)
    expect(buffers.reduce((n, b) => n + b.byteLength, 0)).toBe(699051)
    expect(buffers).toHaveLength(11)
    expect(tail.levels).toHaveLength(buffers.length)
    for (const [i, level] of tail.levels.entries()) {
      const reference = full.levels[i + 2]!
      expect(buffers[i]).toBe(level.buffer)
      expect(level.byteLength).toBe(reference.byteLength)
      expect(level.every((value, j) => value === reference[j])).toBe(true)
    }
  } finally {
    read.mockRestore()
    vi.unstubAllGlobals()
  }
})
