import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RedFormat,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three/webgpu'
import { solarSystem } from '../universe/sol'
import type { SunsetMaps } from './sunset'

export const body = solarSystem().bodies.find((b) => b.id === 'earth')!
function map(width: number, red = false) {
  const t = new DataTexture(null, width, width / 2, red ? RedFormat : undefined)
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.wrapS = RepeatWrapping
  t.generateMipmaps = true
  return t
}
// Fresh maps, promises and lifetime for every loan.
export function loan() {
  const day = map(4096)
  day.colorSpace = SRGBColorSpace
  const maps = { day, lights: map(4096, true), cloud: map(2048) }
  const coast = { bits: new DataTexture(null, 1024, 4096), area: map(2048) }
  const tables = { direct: map(192), diffuse: map(64) }
  const life = new AbortController()
  let resolve!: (maps: SunsetMaps['earth']) => void, reject!: (error: Error) => void
  const promise = new Promise<SunsetMaps['earth']>((yes, no) => {
    resolve = yes
    reject = no
  })
  const delivery = { resolve, reject, promise }
  const inputs = {
    earth: delivery.promise,
    coast: Promise.resolve(coast),
    tables: Promise.resolve(tables),
  }
  return { life, inputs, maps, delivery }
}
