import { DataTexture, HalfFloatType, LinearFilter, RepeatWrapping, RGBAFormat } from 'three/webgpu'
import { readExact } from '../core/images/encoded'
import type { Ship } from '../core/contracts'
import type { Packed } from './scattering'

// G008 transport and cloud layers. See CREDITS.md for the reviewed input.
export const earthBakeHash = '7f44a5a06992d66742b0afec9a8112dbfefa039fe250c2232530e912a5b74de7'
export const cloudBytes = 256 * 256 * 4
export const earthBakeBytes = 20 + 163840 + cloudBytes + 4

// The TGUE v1 header, colour space, dimensions and CRC are covered by the
// whole-file pin. Never lend mutable input bytes to a renderer or worker.
export class EarthBake {
  readonly #source: ArrayBuffer
  private constructor(bytes: ArrayBuffer) {
    this.#source = bytes
  }

  static async load(owner: AbortSignal) {
    owner.throwIfAborted()
    const signal = AbortSignal.any([owner, AbortSignal.timeout(12000)])
    const response = await fetch('/earth-detail.bin', {
      signal,
      mode: 'same-origin',
      redirect: 'error',
      credentials: 'omit',
    })
    if (!response.ok || !response.body) {
      void response.body?.cancel().catch(() => {})
      throw Error('Missing Earth detail')
    }
    const bytes = await readExact(response.body, earthBakeBytes)
    signal.throwIfAborted()
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    signal.throwIfAborted()
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
    if (hash !== earthBakeHash || new Uint16Array(new Uint8Array([1, 0]).buffer)[0] !== 1)
      throw Error('Incompatible Earth detail')
    return new EarthBake(bytes.buffer)
  }

  tables(): Packed {
    return {
      direct: new Uint16Array(this.#source.slice(20, 147476)),
      diffuse: new Uint16Array(this.#source.slice(147476, 163860)),
    }
  }

  cloudPixels() {
    return new Uint8Array(this.#source.slice(163860, -4))
  }

  clouds() {
    return strataTexture(this.cloudPixels())
  }
}

function strataTexture(data: Uint8Array<ArrayBuffer> | null) {
  const map = new DataTexture(data, 256, 256)
  map.wrapS = map.wrapT = RepeatWrapping
  map.minFilter = map.magFilter = LinearFilter
  map.source.dataReady = data !== null
  map.needsUpdate = true
  return map
}

// Allocate through normal admission with no CPU backing until the optional
// packet has passed verification. Keeping the same three texture objects
// lets both shells use a single program each throughout the transition.
export function orbitTextures() {
  function lut(width: number) {
    const map = new DataTexture(null, width, width / 2, RGBAFormat, HalfFloatType)
    map.minFilter = map.magFilter = LinearFilter
    map.source.dataReady = false
    map.needsUpdate = true
    return map
  }
  const direct = lut(192)
  const diffuse = lut(64)
  const strata = strataTexture(null)
  const maps = [direct, diffuse, strata]
  return {
    maps,
    tables: { direct, diffuse, strata },
    fill(bake: EarthBake) {
      const packed = bake.tables()
      direct.image.data = packed.direct
      diffuse.image.data = packed.diffuse
      strata.image.data = bake.cloudPixels()
      for (const map of maps) {
        map.source.dataReady = true
        map.needsUpdate = true
      }
    },
  }
}

// One verified packet per adopted flight. Seal only bytes already available
// to the pilot. A late or failed download never delays or restarts Transfer.
const flights = new WeakMap<Ship, EarthBake>()
export function preparedEarth(ship: Ship) {
  return flights.get(ship)
}

export function orbitDetail() {
  let active: EarthBake | undefined
  return {
    current: () => active,
    interactive(ship: Ship, signal: AbortSignal) {
      if (signal.aborted) return
      performance.clearMarks('earth-detail')
      let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          if (signal.aborted) return
          void EarthBake.load(signal).then(
            (bake) => {
              if (signal.aborted) return
              active = bake
              flights.set(ship, bake)
            },
            () => {
              if (!signal.aborted) performance.mark('earth-detail', { detail: 'fallback' })
            },
          )
        })
      })
      signal.addEventListener(
        'abort',
        () => {
          cancelAnimationFrame(frame)
          if (active && flights.get(ship) === active) flights.delete(ship)
          active = undefined
        },
        { once: true },
      )
    },
  }
}
