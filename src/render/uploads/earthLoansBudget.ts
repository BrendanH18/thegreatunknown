import type { Body } from '../../core/contracts'
import { maps } from '../../core/images/maps'
import { image } from '../../core/runtime/resource'
import { maskBytes } from '../../planet/ground/earth'
import { tableBytes } from '../../planet/scattering/queue'
import { solarSystem } from '../../universe/sol'

export type Width = 4096 | 8192
const earth = solarSystem().bodies.find((body) => body.id === 'earth')!
const air = earth.atmosphere!

// An id alone doesn't certify the optical profile or the body-fixed map frame.
export function checkEarth(body: Body) {
  const a = body.atmosphere
  if (
    body.id !== earth.id ||
    body.kind !== earth.kind ||
    body.parentId !== earth.parentId ||
    body.radius !== earth.radius ||
    body.mu !== earth.mu ||
    body.spinRate !== earth.spinRate ||
    body.primeMeridian !== earth.primeMeridian ||
    body.pole.x !== earth.pole.x ||
    body.pole.y !== earth.pole.y ||
    body.pole.z !== earth.pole.z ||
    !a ||
    a.top !== air.top ||
    a.scaleHeight !== air.scaleHeight ||
    a.pressure !== air.pressure ||
    a.density !== air.density ||
    a.composition !== air.composition
  )
    throw new RangeError('Incompatible Earth profile')
}

const chain = (width: number, format: 'r8' | 'rgba8') =>
  image('texture', { width, height: width / 2, format, mips: 'full' }).bytes
const cloud = chain(2048, 'rgba8')
const coastAndTables = maskBytes + chain(2048, 'r8') + tableBytes
const retained = maskBytes + 2048 * 1024 + tableBytes
const pair = (width: Width) => chain(width, 'rgba8') + chain(width, 'r8')

// One C1805 lease and one C1505 queue per generation. Only C1102 may
// share physical textures. The incumbent's packed image sources are gone.
export function earthLoanCost(width: Width, incumbent?: Width) {
  if (width !== 4096 && width !== 8192) throw new RangeError('Invalid Earth width')
  const fresh = width !== incumbent
  const packed = (fresh ? pair(width) : 0) + (incumbent ? 0 : cloud)
  const encoded =
    (fresh ? maps[`day-${width}`].bytes + maps[`lights-${width}`].bytes : 0) +
    (incumbent ? 0 : maps.cloud.bytes)
  const copies = incumbent ? 2 : 1
  // Allow a full extra RGBA plane, bitmap strip, row swap, compressed
  // copies, coast expansion and C1505 worker scratch. Not a process RSS cap.
  const scratch =
    (fresh ? 2 * width * width + 4 * width * 257 : 0) +
    2 * (encoded + 129635) +
    maskBytes +
    384 * 1024
  return {
    packed,
    encoded,
    scratch,
    cpuBytes: packed + copies * retained + scratch,
    textureBytes: packed + (incumbent ? pair(incumbent) + cloud : 0) + copies * coastAndTables,
    uploadBytes: packed + retained,
    residentCpu: retained,
    residentTextures: pair(width) + cloud + coastAndTables,
  }
}
