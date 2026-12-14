import type { Burn } from '../../src/core/contracts'

// Inputs transcribed from the Moon-targeted chart. Use whole km and seconds,
// and the Δv budget in m/s. No access to path vertices or state vectors.
export interface Marker {
  km: number
  seconds: number
  lunarLeg: boolean
  moonOnly: boolean
  horizon: boolean
}

export const seed: Readonly<Burn> = {
  time: 21133820,
  prograde: -223,
  normal: 721,
  radial: 85,
}

export function trim(reference: number, budget: number, read: (node: Burn) => Marker) {
  if (!(Number.isFinite(reference + budget) && seed.time - reference >= 120))
    return { abort: 'missed correction' } as const
  if (budget < 1800) return { abort: 'correction reserve' } as const
  let best = seed
  let error = Infinity
  let probes = 0
  function tryEdit(node: Burn) {
    if (Math.hypot(node.prograde, node.normal, node.radial) + 1000 > budget) return
    const m = read(node)
    probes++
    if (
      !m.horizon ||
      !m.lunarLeg ||
      !Number.isFinite(m.seconds + m.km) ||
      !(m.seconds > node.time - reference && m.km > 0)
    )
      return
    const miss = Math.abs(m.km - 6800)
    if (miss < error) {
      error = miss
      best = node
    }
    return miss <= 200
  }
  if (tryEdit(seed)) return { node: seed, probes }
  // Keep each pair symmetric around the best edit so far. Earlier edits
  // win ties. Bound even a flat or entirely missing response to 25 edits.
  for (const step of [32, 16, 8, 4, 2, 1]) {
    for (const key of ['prograde', 'normal'] as const) {
      const base = best
      for (const sign of [1, -1]) {
        const node = { ...base, [key]: base[key] + sign * step }
        if (tryEdit(node)) return { node, probes }
      }
    }
  }
  return { abort: 'no corridor', probes } as const
}

export function brake(
  reference: number,
  budget: number,
  marker: Marker,
  altitudeKm: number,
  speed: number,
) {
  const { km, seconds, lunarLeg, horizon } = marker
  if (
    !horizon ||
    !lunarLeg ||
    !Number.isFinite(reference + budget + seconds + altitudeKm + speed) ||
    !(seconds >= 120 && km >= 5000 && km <= 8500 && altitudeKm + 1737 > km && speed > 0)
  )
    return { abort: 'unsafe arrival' } as const
  // Two-body energy from HUD speed (m/s) and altitude to chart closest.
  // Use a rounded Sol Moon GM in m³/s² and mean radius in km.
  const mu = 4.9028e12
  const circular = Math.sqrt(mu / (km * 1000))
  const incoming = Math.sqrt(speed ** 2 + 2 * (circular ** 2 - mu / ((altitudeKm + 1737) * 1000)))
  const cost = Math.round(incoming - circular)
  if (!(cost > 0 && cost <= 900)) return { abort: 'outside brake envelope' } as const
  if (cost + 100 > budget) return { abort: 'brake reserve' } as const
  return { node: { time: reference + seconds, prograde: -cost, normal: 0, radial: 0 } }
}
