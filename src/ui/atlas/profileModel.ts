import type { Body, Destination, StarSystem } from '../../core/contracts'
import { propagate } from '../../physics/conics'

export const au = 149_597_870_700
export const year = 31_557_600
export const solarMass = 1.3271244004127942e20 / 6.6743e-11
export const solarLight = 3.828e26

// Sol is a reference system, outside the dwarf generator. Use the same
// one-Sun calibration as universe/formation, never extrapolate a missing HYG fit.
export function estimates({ star, estimates }: Destination) {
  if (star.id !== 'sun') return estimates
  return {
    luminosityWatts: solarLight,
    lifetimeSeconds: 1e10 * year,
    habitableInner: 0.99 * au,
    habitableOuter: 1.7 * au,
    frostLine: 2.7 * au,
  }
}

// Match render/sky's three Planck bands and 6600 K white. Normalize to
// the brightest channel and encode sRGB for a swatch independent of flux.
export function blackbody(temperature: number) {
  if (!(temperature > 0 && Number.isFinite(temperature))) return
  const k = Math.min(50000, Math.max(1500, temperature))
  const bands = [610, 550, 465].map((nm) => {
    const t = 14387769 / nm
    return Math.expm1(t / 6600) / Math.expm1(t / k)
  })
  const peak = Math.max(...bands)
  function channel(x: number) {
    const v = x / peak
    const s = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055
    return Math.round(255 * s)
      .toString(16)
      .padStart(2, '0')
  }
  return '#' + bands.map(channel).join('')
}

function ellipse(body: Body, parent: Body) {
  const orbit = body.orbit
  if (!orbit || body.parentId !== parent.id) return
  const { periapsis: near, eccentricity: e } = orbit
  const axis = near / (1 - e)
  const mu = body.mu + parent.mu
  const period = 2 * Math.PI * Math.sqrt(axis ** 3 / mu)
  if (!(near > 0 && e >= 0 && e < 1 && period > 0 && Number.isFinite(period))) return
  return { body, orbit, axis, near, far: axis * (1 + e), period, mu }
}

export function planets(system: StarSystem) {
  const star = system.bodies.find((b) => b.id === system.star.id)
  if (!star) return []
  return system.bodies
    .flatMap((body) => {
      if (body.kind === 'star') return []
      const path = ellipse(body, star)
      return path ? [path] : []
    })
    .sort((a, b) => a.axis - b.axis)
}

export function ruler(low: number, high: number) {
  const left = Math.floor(Math.log10(low / au))
  const right = Math.max(left + 1, Math.ceil(Math.log10(high / au)))
  const percent = (metres: number) => (100 * (Math.log10(metres / au) - left)) / (right - left)
  return { left, right, percent }
}

export function binary(system: StarSystem, time?: number) {
  const primary = system.bodies.find((b) => b.id === system.star.id)
  const companion = system.companions[0]
  if (!companion) return
  const secondary = system.bodies.find((b) => b.id === companion.id)
  if (!primary || !secondary || secondary.kind !== 'star' || secondary.mu <= 0) return
  const path = ellipse(secondary, primary)
  if (!path || primary.mu <= 0) return
  // View along the orbit normal, with periastron to the right. Only the
  // basis changes. Use the flight solver for elapsed time, including epoch.
  const orbit = { ...path.orbit, inclination: 0, ascendingNode: 0, argumentOfPeriapsis: 0 }
  const f = secondary.mu / path.mu
  const position = { x: 0, y: 0, z: 0 }
  const state = { position, velocity: { ...position } }
  const epoch = time !== undefined && Number.isFinite(time) ? time : orbit.epoch
  const { mu, period } = path
  function sample(fraction: number) {
    propagate(orbit, mu, epoch + fraction * period, state)
    return position
  }
  return { ...path, primary, companion, f, sample }
}
