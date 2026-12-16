import type { CameraPose, Renderer, Session } from '../core/contracts'

// 32 MiB of RGBA8, including UHD. Allow a further 2 MiB for filtering,
// deflate overhead and metadata. Never scale the caller's frame to fit.
const maxPixels = 8 * 1024 * 1024
const maxBytes = 34 * 1024 * 1024
type HeldFrame = () => { session: Session; pose: CameraPose }

function interrupted(reason: string) {
  return new DOMException(reason, 'AbortError')
}

async function validate(blob: Blob | null, width: number, height: number, check: () => void) {
  if (!blob || blob.type !== 'image/png' || blob.size < 57 || blob.size > maxBytes)
    throw new Error('Missing or oversized PNG')
  const header = new DataView(await blob.slice(0, 24).arrayBuffer())
  const end = new DataView(await blob.slice(-12).arrayBuffer())
  check()
  if (
    header.getUint32(0) !== 0x89504e47 ||
    header.getUint32(4) !== 0x0d0a1a0a ||
    header.getUint32(8) !== 13 ||
    header.getUint32(12) !== 0x49484452 ||
    header.getUint32(16) !== width ||
    header.getUint32(20) !== height ||
    end.getUint32(0) !== 0 ||
    end.getUint32(4) !== 0x49454e44 ||
    end.getUint32(8) !== 0xae426082
  )
    throw new Error('Invalid PNG or wrong backing dimensions')

  // Decode before publication. Probe a thumbnail for a discarded canvas or
  // transparent composite. The original immutable PNG is the only output.
  const bitmap = await createImageBitmap(blob)
  try {
    check()
    if (bitmap.width !== width || bitmap.height !== height) throw new Error('Wrong decoded size')
    const sample = document.createElement('canvas')
    sample.width = sample.height = 64
    const context = sample.getContext('2d')
    if (!context) throw new Error('Cannot validate photograph')
    context.drawImage(bitmap, 0, 0, 64, 64)
    const { data } = context.getImageData(0, 0, 64, 64)
    let detail = false
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] !== 255) throw new Error('Transparent photograph')
      if (data[i] !== data[0] || data[i + 1] !== data[1] || data[i + 2] !== data[2]) detail = true
    }
    if (!detail) throw new Error('Empty photograph')
  } finally {
    bitmap.close()
  }
  return blob
}

/** One owner per live renderer. The root holds the presented flight and
 * supplies the current session and pose synchronously when a draw can start.
 * No borrowed state is needed by the encoder or returned to the caller. */
export function createPhotographer(canvas: HTMLCanvasElement, renderer: Renderer) {
  let active: { start(): void; cancel(reason: string): void } | undefined
  let disposed = false
  let busy = false
  let completed = 0
  let cancelled = 0
  let failures = 0
  function dispose() {
    disposed = true
    active?.cancel('Photography stopped')
    canvas.removeEventListener('webglcontextlost', dispose)
  }
  canvas.addEventListener('webglcontextlost', dispose)
  void renderer.lost.then(dispose)

  function capture(read: HeldFrame, signal?: AbortSignal) {
    return new Promise<Blob>((resolve, reject) => {
      if (disposed || signal?.aborted) throw interrupted('Inactive photograph request')
      const { width, height } = canvas
      if (!width || !height || Math.max(width, height) > 4096 || width * height > maxPixels)
        throw new RangeError('Invalid or oversized photograph')
      const draws = renderer.stats().draws
      if (typeof draws !== 'number' || !Number.isSafeInteger(draws))
        throw new Error('Cannot identify frame')
      const before = draws
      const connected = canvas.isConnected
      const gl = renderer.backend === 'webgl2' && canvas.getContext('webgl2')
      active?.cancel('Photograph replaced')
      const abort = () => cancel('Photograph cancelled')
      // Includes resize away and back to the same dimensions between tasks.
      const observer = new MutationObserver(() => cancel('Backing store reset'))
      observer.observe(canvas, { attributeFilter: ['width', 'height'] })
      signal?.addEventListener('abort', abort, { once: true })
      function release() {
        observer.disconnect()
        signal?.removeEventListener('abort', abort)
        active = undefined
      }
      function cancel(reason: string) {
        if (active !== request) return
        cancelled++
        release()
        reject(interrupted(reason))
      }
      function check(expected = before + 1) {
        if (active !== request) throw interrupted('Inactive photograph')
        const stats = renderer.stats()
        if (
          (connected && !canvas.isConnected) ||
          (gl && gl.isContextLost()) ||
          observer.takeRecords().length ||
          canvas.width !== width ||
          canvas.height !== height ||
          stats.width !== width ||
          stats.height !== height ||
          stats.draws !== expected
        )
          throw interrupted('Obsolete photograph')
      }
      function snapshot() {
        check(before)
        const { session, pose } = read()
        check(before)
        renderer.draw(session, pose, 0)
        check()
        // Snapshot the opaque, tone-mapped drawing buffer in this task,
        // before presentation can discard it. Never read an idle canvas.
        return new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
      }
      async function start() {
        busy = true
        try {
          const encoded = await snapshot()
          check()
          const png = await validate(encoded, width, height, check)
          check()
          completed++
          release()
          resolve(png)
        } catch (error) {
          if (active === request) {
            if (error instanceof DOMException && error.name === 'AbortError') cancelled++
            else failures++
            release()
            reject(error)
          }
        } finally {
          // toBlob cannot be interrupted. Drain it before starting the
          // newest request, even after promptly rejecting an obsolete one.
          busy = false
          active?.start()
        }
      }
      const request = { start, cancel }
      active = request
      if (!busy) void start()
    })
  }
  return {
    capture,
    dispose,
    stats: () => ({ busy, pending: !!active, completed, cancelled, failures, disposed }),
  }
}
