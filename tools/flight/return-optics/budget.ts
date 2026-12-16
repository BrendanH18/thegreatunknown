import { returnPixels } from '../return-view/pace'
import { earthLoanCost, type Width } from '../../../src/render/uploads/earthLoansBudget'
import { reservation } from '../../../src/planet/ground/mesh'
import { maskBytes } from '../../../src/planet/ground/earth'
import { splitLimit } from '../../../src/planet/ground/lod'
import { tileLength } from '../../../src/planet/ground/tile'
import { shadowBytes } from '../../../src/planet/ground/earthReliefShadow'
import { maxPoints, setBytes } from '../../../src/render/deepSkySet'
import { limits } from '../../../src/core/runtime/residency'

export const grant = limits.low.upload
// The ramp, cut, shadow, material and per-object uniforms share a turn.
// A completed sky has no streaming work during this accepted Earth flight.
export const drawReserve = 256 * 1024
export function terrainGrant(bytes: number) {
  if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > grant)
    throw RangeError('Invalid terrain grant')
  return Math.min(bytes, grant - drawReserve)
}
export function budget(w: number, h: number, mapWidth: Width) {
  if (
    !Number.isSafeInteger(w) ||
    !Number.isSafeInteger(h) ||
    w < 1 ||
    h < 1 ||
    Math.max(w, h) > 1440 ||
    w * h > returnPixels.ultra
  )
    throw RangeError('Invalid return drawing size')
  const cost = earthLoanCost(mapWidth)
  // HDR and smooth with depth, sky without depth, up to four bytes
  // of backend depth, one canvas colour buffer and 2x2 staging.
  const targets = 40 * w * h + 48
  const textures = cost.textureBytes + setBytes + shadowBytes
  const geometry = reservation + maxPoints * 32 + 140
  // Separate allowance for API-side uniforms and fixed geometry. Check
  // against the measured backend allocation high water mark in the probe.
  const incidental = 8 * 1024 ** 2
  // Two main-thread ground snapshots and two worker clones. Include
  // internal nodes of the quadtree and both lane results in transit.
  const terrainArrays =
    4 * maskBytes + (6 + 4 * splitLimit + 2) * tileLength * 8 + reservation + shadowBytes
  const skyArrays = setBytes + maxPoints * 32
  const loadingArrays = cost.cpuBytes + skyArrays + 2 * 512 * 256 * 16
  const activeArrays = cost.residentCpu + terrainArrays + skyArrays
  return {
    cost,
    targets,
    textures,
    geometry,
    incidental,
    loadingArrays,
    activeArrays,
    total: targets + textures + geometry + incidental,
  }
}
