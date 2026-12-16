import type { Body } from '../../core/contracts'

type RGB = readonly [number, number, number]
const rayleigh = [5.802, 13.558, 33.1] as const
// Sea-level extinction and scattering in inverse megametres. The aerosol
// scale, single-scattering albedo and HG asymmetry are independent of gas.
const optics = {
  earth: {
    gas: 1,
    aerosol: [4.44, 4.44, 4.44],
    albedo: [0.9, 0.9, 0.9],
    height: 1200,
    g: [0.8, 0.8, 0.8],
    ozone: [0.65, 1.881, 0.085],
    au: 1,
  },
  mars: {
    gas: 0.02,
    aerosol: [36, 33, 27],
    albedo: [0.97, 0.91, 0.83],
    height: 10000,
    g: [0.62, 0.7, 0.83],
    ozone: [0, 0, 0],
    au: 1.524,
  },
  titan: {
    gas: 4,
    aerosol: [67, 81, 100],
    albedo: [0.96, 0.86, 0.56],
    height: 45000,
    g: [0.7, 0.7, 0.7],
    ozone: [0, 0, 0],
    au: 9.58,
  },
} as const

export function profile({ id, radius, atmosphere }: Pick<Body, 'id' | 'radius' | 'atmosphere'>) {
  if (!(id === 'earth' || id === 'mars' || id === 'titan') || !atmosphere)
    throw Error('Missing optical profile')
  const p = optics[id]
  const coefficients = (v: RGB, factor = 1): RGB => [
    v[0] * factor * 1e-6,
    v[1] * factor * 1e-6,
    v[2] * factor * 1e-6,
  ]
  return {
    radius,
    top: atmosphere.top,
    scale: atmosphere.scaleHeight,
    height: p.height,
    gas: coefficients(rayleigh, p.gas),
    aerosol: coefficients(p.aerosol),
    albedo: p.albedo,
    ozone: coefficients(p.ozone),
    g: p.g,
    sunRadius: Math.asin(695700000 / (149597870700 * p.au)),
  }
}
export type Profile = ReturnType<typeof profile>

export const width = 192,
  rows = 96,
  diffuseWidth = 64,
  diffuseRows = 32
export function horizon(radius: number, h: number) {
  return -Math.sqrt(h * (2 * radius + h)) / (radius + h)
}

// Integrate a column to the outer boundary. Only unoccluded rays enter the
// table, including both halves of grazing paths. Quadrature in metres.
export function transmission(p: Profile, h: number, mu: number, steps = 128) {
  const r = p.radius + h,
    b = r * mu
  const span = Math.sqrt(b * b + (p.top - h) * (2 * p.radius + h + p.top)) - b
  let gas = 0,
    aerosol = 0,
    ozone = 0
  for (let i = 0; i < steps; i++) {
    const d = (span * (i + 0.5)) / steps
    const z = Math.max(0, Math.sqrt(r * r + d * (d + 2 * b)) - p.radius)
    gas += Math.exp(-z / p.scale)
    aerosol += Math.exp(-z / p.height)
    ozone += Math.max(0, 1 - Math.abs(z - 25000) / 15000)
  }
  const channel = (c: 0 | 1 | 2) =>
    Math.exp((-(p.gas[c] * gas + p.aerosol[c] * aerosol + p.ozone[c] * ozone) * span) / steps)
  return [channel(0), channel(1), channel(2)] as const
}

export function directTable(p: Profile) {
  const data = new Float32Array(width * rows * 4)
  for (let y = 0; y < rows; y++) {
    const h = p.top * (y / (rows - 1)) ** 2,
      low = horizon(p.radius, h)
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1)
      const mu = low + ((1 - low) * u * (u + 0.1)) / 1.1
      data.set(transmission(p, h, mu), 4 * (y * width + x))
    }
  }
  return data
}

export function sampleSun(
  p: Profile,
  data: Float32Array,
  h: number,
  mu: number,
  out: Float64Array,
) {
  const low = horizon(p.radius, h)
  if (mu < low) return out.fill(0)
  const u = Math.sqrt((1.1 * (mu - low)) / (1 - low) + 0.0025) - 0.05
  return bilinear(data, Math.max(0, u), Math.sqrt(h / p.top), width, rows, out)
}

function bilinear(
  data: Float32Array,
  s: number,
  t: number,
  w: number,
  h: number,
  out: Float64Array,
) {
  const u = s * (w - 1),
    v = t * (h - 1)
  const x = Math.min(w - 2, Math.floor(u)),
    y = Math.min(h - 2, Math.floor(v))
  const i = 4 * (y * w + x)
  for (let c = 0; c < 3; c++) {
    const j = i + c,
      k = j + w * 4
    const a = data[j]! + (data[j + 4]! - data[j]!) * (u - x)
    const b = data[k]! + (data[k + 4]! - data[k]!) * (u - x)
    out[c] = a + (b - a) * (v - y)
  }
  return out
}

// Mean radiance of the sky for unit beam irradiance. Approximate successive
// orders as isotropic with the same local return fraction (Hillaire 2020).
// A second pass transports that estimate across heights and solar angles.
export function diffuse(
  p: Profile,
  data: Float32Array,
  h: number,
  mu: number,
  n = 6,
  steps = 32,
  previous?: Float32Array,
) {
  const source = new Float64Array(3),
    feedback = new Float64Array(3)
  const sun = new Float64Array(3),
    through = new Float64Array(3),
    sky = new Float64Array(3)
  const r = p.radius + h,
    cutoff = horizon(p.radius, h)
  for (let i = 0; i < n; i++) {
    // Equal bin counts above and below the horizon, weighted by solid angle.
    const s = (2 * (i + 0.5)) / n - 1
    const weight = 1 - Math.sign(s) * cutoff
    const cos = cutoff + weight * s,
      b = r * cos
    const end =
      cos < cutoff
        ? -b - Math.sqrt(b * b - h * (r + p.radius))
        : -b + Math.sqrt(b * b + (p.top - h) * (r + p.radius + p.top))
    for (let j = 0; j < n; j++) {
      const dot =
        cos * mu + Math.sqrt((1 - cos * cos) * (1 - mu * mu)) * Math.cos((Math.PI * (j + 0.5)) / n)
      through.fill(1)
      for (let k = 0; k < steps; k++) {
        const d = (end * (k + 0.5)) / steps
        const z = Math.max(0, Math.sqrt(r * r + d * (d + 2 * b)) - p.radius)
        const solar = (r * mu + d * dot) / (p.radius + z)
        sampleSun(p, data, z, solar, sun)
        if (previous)
          bilinear(
            previous,
            0.5 + 0.5 * Math.sign(solar) * Math.sqrt(Math.abs(solar)),
            Math.sqrt(z / p.top),
            diffuseWidth,
            diffuseRows,
            sky,
          )
        const gas = Math.exp(-z / p.scale),
          mie = Math.exp(-z / p.height)
        const ozone = Math.max(0, 1 - Math.abs(z - 25000) / 15000)
        for (let c = 0; c < 3; c++) {
          const a = p.gas[c]! * gas,
            m = p.aerosol[c]! * mie
          const extinction = a + m + p.ozone[c]! * ozone
          const t = Math.exp((-extinction * end) / steps)
          const factor = (weight * through[c]! * (1 - t) * (a + m * p.albedo[c]!)) / extinction
          source[c]! += factor * (sun[c]! / (4 * Math.PI) + sky[c]!)
          feedback[c]! += factor
          through[c]! *= t
        }
      }
    }
  }
  for (let c = 0; c < 3; c++) source[c]! /= previous ? n * n : n * n - feedback[c]!
  return source
}

export function diffuseTable(p: Profile, data: Float32Array, previous?: Float32Array) {
  const result = new Float32Array(diffuseWidth * diffuseRows * 4)
  for (let y = 0; y < diffuseRows; y++) {
    for (let x = 0; x < diffuseWidth; x++) {
      const s = (2 * x) / (diffuseWidth - 1) - 1
      result.set(
        diffuse(p, data, p.top * (y / (diffuseRows - 1)) ** 2, s * Math.abs(s), 6, 32, previous),
        4 * (y * diffuseWidth + x),
      )
    }
  }
  return result
}

// Worker path. Along a row the chord, density, attenuation and feedback
// depend on elevation but not azimuth or solar angle. Reuse 32 cells at
// a time. Keep the reference's i,j,k addition order for each output.
export function rowDiffuse(p: Profile, data: Float32Array, previous?: Float32Array) {
  const result = new Float32Array(diffuseWidth * diffuseRows * 4)
  const n = 6,
    steps = 32
  const source = new Float64Array(3 * diffuseWidth),
    feedback = new Float64Array(3)
  const d = new Float64Array(steps),
    height = new Float64Array(steps),
    factor = new Float64Array(steps * 3)
  const through = new Float64Array(3),
    sun = new Float64Array(3),
    sky = new Float64Array(3)
  for (let y = 0; y < diffuseRows; y++) {
    const h = p.top * (y / (diffuseRows - 1)) ** 2,
      r = p.radius + h,
      cutoff = horizon(p.radius, h)
    source.fill(0)
    feedback.fill(0)
    for (let i = 0; i < n; i++) {
      const s = (2 * (i + 0.5)) / n - 1,
        weight = 1 - Math.sign(s) * cutoff,
        cos = cutoff + weight * s,
        b = r * cos
      const end =
        cos < cutoff
          ? -b - Math.sqrt(b * b - h * (r + p.radius))
          : -b + Math.sqrt(b * b + (p.top - h) * (r + p.radius + p.top))
      through.fill(1)
      for (let k = 0; k < steps; k++) {
        const distance = (d[k] = (end * (k + 0.5)) / steps)
        const z = (height[k] = Math.max(
          0,
          Math.sqrt(r * r + distance * (distance + 2 * b)) - p.radius,
        ))
        const gas = Math.exp(-z / p.scale),
          mie = Math.exp(-z / p.height)
        const ozone = Math.max(0, 1 - Math.abs(z - 25000) / 15000)
        for (let c = 0; c < 3; c++) {
          const a = p.gas[c]! * gas,
            m = p.aerosol[c]! * mie
          const extinction = a + m + p.ozone[c]! * ozone
          const t = Math.exp((-extinction * end) / steps)
          factor[k * 3 + c] = (weight * through[c]! * (1 - t) * (a + m * p.albedo[c]!)) / extinction
          through[c]! *= t
        }
      }
      for (let x = 0; x < diffuseWidth; x++) {
        const u = (2 * x) / (diffuseWidth - 1) - 1,
          mu = u * Math.abs(u)
        for (let j = 0; j < n; j++) {
          const dot =
            cos * mu +
            Math.sqrt((1 - cos * cos) * (1 - mu * mu)) * Math.cos((Math.PI * (j + 0.5)) / n)
          for (let k = 0; k < steps; k++) {
            const z = height[k]!,
              solar = (r * mu + d[k]! * dot) / (p.radius + z)
            sampleSun(p, data, z, solar, sun)
            if (previous)
              bilinear(
                previous,
                0.5 + 0.5 * Math.sign(solar) * Math.sqrt(Math.abs(solar)),
                Math.sqrt(z / p.top),
                diffuseWidth,
                diffuseRows,
                sky,
              )
            for (let c = 0; c < 3; c++) {
              const f = factor[3 * k + c]!
              source[x * 3 + c]! += f * (sun[c]! / (4 * Math.PI) + sky[c]!)
              if (x === 0) feedback[c]! += f
            }
          }
        }
      }
    }
    for (let x = 0; x < diffuseWidth; x++)
      for (let c = 0; c < 3; c++) {
        result[4 * (y * diffuseWidth + x) + c] =
          source[x * 3 + c]! / (previous ? n * n : n * n - feedback[c]!)
      }
  }
  return result
}
