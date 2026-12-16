import type { ContactSite } from '../core/contactWorkerProtocol'
import { patchBytes, type Patch } from '../planet/ground/contact'
import { solarSystem } from '../universe/sol'

// Pinned C805 R3, same first normalization as lunarSite(). The adapter
// never receives a caller-provided body, builder, collision buffer or rig.
export function requestSite(generation: number): ContactSite {
  const x = 1 / Math.sqrt(1 + 0.42 ** 2 + 0.2 ** 2)
  return {
    body: 'moon',
    generation,
    kind: 'rocky',
    radius: 1737400,
    seed: 1106,
    axis: { x, y: 0.42 * x, z: 0.2 * x },
  }
}

// SHA-256 of every geometry byte from lunarSite(). Validate the floating
// axes on this engine: WebKit's hypot rounds the east axis differently.
const identity = 'f69d6beeea63db8489609f6f9b50b1df202971991c02a0590925c5692056290f'
export async function verify(input: Patch) {
  const site = requestSite(1)
  const length = Math.hypot(site.axis.x, site.axis.y, site.axis.z)
  const p = structuredClone(input, {
    transfer: [input.vertices.buffer, input.indices.buffer, input.excluded.buffer],
  })
  const { x, y, z } = p.up
  const rho = Math.hypot(x, y)
  const e = p.east,
    n = p.north
  if (!(
    x === site.axis.x / length &&
    y === site.axis.y / length &&
    z === site.axis.z / length &&
    p.kind === site.kind &&
    p.radius === site.radius &&
    p.seed === site.seed &&
    p.height === -834.8810175391841 &&
    p.peakGrade === 0.08405898209509842 &&
    p.peakError === 0.0009777082595974207 &&
    e.x === -y / rho &&
    e.y === x / rho &&
    e.z === 0 &&
    n.x === -z * e.y &&
    n.y === z * e.x &&
    n.z === x * e.y - y * e.x
  ))
    throw Error('Unverified lunar basis')
  const bytes = new Uint8Array(patchBytes)
  let offset = 0
  for (const array of [p.vertices, p.indices, p.excluded]) {
    bytes.set(new Uint8Array(array.buffer), offset)
    offset += array.byteLength
  }
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  if (Array.from(hash, (n) => n.toString(16).padStart(2, '0')).join('') !== identity)
    throw Error('Unverified lunar geometry')
  const key = Object.freeze({})
  verified.set(key, p)
  return key
}
const verified = new WeakMap<object, Patch>()
export function deliveredSite(key: object) {
  const patch = verified.get(key)
  if (!patch) throw Error('Unknown terrain proof')
  verified.delete(key)
  const system = solarSystem()
  const moon = system.bodies.find((b) => b.id === 'moon')!
  if (moon.atmosphere) throw RangeError('Vacuum required')
  return { system, moon, patch }
}
