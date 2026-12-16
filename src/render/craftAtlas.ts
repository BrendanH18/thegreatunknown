import {
  DataArrayTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
} from 'three/webgpu'

const size = 524320
// Count actual admission opportunities, including paused redraws. A
// permanently busy view must eventually stop waking the frozen backdrop.
const maxAttempts = 16
const digest = '8dffaf7aa1e1450c0b5848882d203a4beaf8d62e627e27b359f8b5a01b863bbf'

// Hash covers version, dimensions, channel layout and every texel. Bound
// decoded bytes even with chunked delivery or a misleading Content-Length.
export async function readCraft(signal: AbortSignal) {
  const response = await fetch('/craft.bin', { signal, redirect: 'error', credentials: 'omit' })
  const reader = response.body?.getReader()
  if (!reader) throw Error('Missing skiff body')
  const bytes = new Uint8Array(size)
  let offset = 0
  try {
    if (response.status !== 200) throw Error('Skiff unavailable')
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      if (offset + chunk.value.length > size) throw Error('Oversize skiff')
      bytes.set(chunk.value, offset)
      offset += chunk.value.length
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
  signal.throwIfAborted()
  if (offset !== size) throw Error('Incomplete skiff')
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  signal.throwIfAborted()
  if (hash.some((byte, i) => byte !== parseInt(digest.slice(i * 2, i * 2 + 2), 16)))
    throw Error('Unknown skiff data')
  return bytes.subarray(32)
}

// First draw and offline fallback. The same UVs and linear shader receive
// broad scoring, foil folds and brushed reflections before fine detail.
function primer() {
  const data = new Uint8Array(16 * 16 * 8 * 4)
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const i = (x + 16 * y) * 4
      const line = x === 0 || y === 0
      const joint = y % 4 === 0 || (x + 4 * Math.floor(y / 4)) % 8 === 0
      const fold = Math.round(14 * Math.sin(2.35619449 * (x + y)))
      const brush = (y * 11) % 16
      data.set([128, 128, line ? 240 : 255, line ? 195 : 228], i)
      data.set([128, 128, 255, 218 + brush], i + 1024)
      data.set([128 + fold, 128 - fold, 244, 222 + fold], i + 2048)
      data.set([128, 128, 250, joint ? 195 : 225], i + 3072)
      data.set([119, 10], i + 4096)
      data.set([75 + brush, 193], i + 5120)
      data.set([86 + fold, 164], i + 6144)
      data.set([115, 69], i + 7168)
    }
  }
  return data
}

export function createCraftAtlas() {
  const map = new DataArrayTexture(primer(), 16, 16, 8)
  map.name = 'Survey 07 • linear finishes'
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  let state = 'primer'
  let pending: DataArrayTexture['image'] | undefined
  let attempts = 0
  const lifetime = new AbortController()
  const { signal } = lifetime
  async function load() {
    state = 'loading'
    const timer = setTimeout(() => lifetime.abort(), 15000)
    try {
      const pixels = await readCraft(signal)
      signal.throwIfAborted()
      pending = { data: pixels, width: 128, height: 128, depth: 8 }
      state = 'pending'
    } catch {
      if (state !== 'disposed') state = 'fallback'
    } finally {
      clearTimeout(timer)
    }
  }
  return {
    map,
    request() {
      if (state === 'primer') return load()
    },
    due: () => !!pending,
    apply(admit: (image: DataArrayTexture['image']) => 'admit' | 'defer' | 'reject') {
      if (!pending) return
      const image = pending
      let decision
      try {
        decision = admit(image)
      } catch {
        decision = 'reject'
      }
      if (signal.aborted) return
      if (decision === 'defer' && ++attempts < maxAttempts) return
      pending = undefined
      if (decision !== 'admit') {
        state = 'fallback'
        return
      }
      // Only now dirty the same texture shared by the ship and cockpit.
      map.image = image
      map.needsUpdate = true
      map.dispose()
      state = 'baked'
    },
    stats: () => ({
      craftFinish: state,
      craftTextureBytes: state === 'disposed' ? 0 : map.image.width === 128 ? 699040 : 10912,
    }),
    dispose() {
      if (state === 'disposed') return
      state = 'disposed'
      lifetime.abort()
      pending = undefined
      map.dispose()
    },
  }
}
