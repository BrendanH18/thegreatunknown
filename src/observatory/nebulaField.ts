import { Matrix4, Quaternion, Vector3 } from 'three/webgpu'
import type { Star } from '../core/contracts'
import type { Complex } from '../universe/nebulae'
import type { NebulaPacket } from '../universe/nebulaWindow'
import { cataloguePoint } from '../universe/skyBoundary'

// Stand inside the ionized shell, facing across its molecular ridge.
// Derive the instrument frame from the measured spine and its central knot.
export function station(cloud: Complex) {
  const { centre, dust, radius } = cloud
  const along = new Vector3().subVectors(dust.at(-1)!.position, dust[0]!.position).normalize()
  const inward = new Vector3().subVectors(centre, dust[6]!.position)
  const back = new Vector3().crossVectors(along, inward).normalize()
  const up = new Vector3().crossVectors(back, along)
  const eye = new Vector3()
    .copy(centre)
    .addScaledVector(back, 0.7 * radius)
    .addScaledVector(up, -0.22 * radius)
    .addScaledVector(along, 0.1 * radius)
  const host = new Vector3().subVectors(centre, eye).normalize()
  const orientation = new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(along, up, back),
  )
  return { eye, host, along, up, back, orientation }
}

// Approximate camera response at 610, 550 and 465 nm relative to a 6600 K white.
function band(nm: number, temperature: number) {
  return Math.expm1(14387769 / nm / 6600) / Math.expm1(14387769 / nm / temperature)
}

export function starlight(packet: NebulaPacket, sample: readonly Star[], cloud: Complex) {
  const rays = new Float32Array(sample.length * 4)
  const colours = new Float32Array(sample.length * 3)
  let count = 0,
    source = false
  for (const star of sample) {
    // Includes foreground extinction to the star itself and smooth interstellar dust.
    const point = cataloguePoint(packet, star)
    if (!point || !point.flux) continue
    const { position, temperature } = star
    if (star.id === cloud.sourceId) source = new Vector3().copy(cloud.centre).equals(position)
    const k = Math.max(1500, Math.min(50000, temperature))
    const r = band(610, k),
      g = band(550, k),
      b = band(465, k)
    const white = 0.2126 * r + 0.7152 * g + 0.0722 * b
    rays[count * 4] = (position.x - packet.eye.x) / point.range
    rays[count * 4 + 1] = (position.y - packet.eye.y) / point.range
    rays[count * 4 + 2] = (position.z - packet.eye.z) / point.range
    rays[count * 4 + 3] = point.flux
    colours[count * 3] = r / white
    colours[count * 3 + 1] = g / white
    colours[count * 3 + 2] = b / white
    count++
  }
  if (!source) throw Error('Missing ionizing star')
  return { rays, colours, count }
}
