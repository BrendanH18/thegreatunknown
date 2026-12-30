import type { AirReading, Body, State } from '../core/contracts'

// Explorer fixture assumptions. Projected area is independent of the heated patch.
const areaM2 = 8
const cd = 1.5

/** Drag force per metre per second of airspeed, in kg/s. */
export function dragFactor(density: number, speed: number) {
  return 0.5 * density * cd * areaM2 * speed
}

export function airSample() {
  return {
    acceleration: { x: 0, y: 0, z: 0 },
    density: 0,
    pressurePa: 0,
    dynamicPa: 0,
    speed: 0,
    dissipationW: 0,
    inertialW: 0,
    dragRate: 0,
  }
}

/** Drag only. State relative to this body's centre, in parallel inertial axes.
 * The spherical gas field is stationary in these axes even as the body spins. */
export function evaluateAir(
  body: Body,
  { position: p, velocity: v }: State,
  massKg: number,
  out: ReturnType<typeof airSample>,
  // Continue the gas-side field smoothly for RK stages and crossing probes.
  // The live stepper stops at the first exit before accepting any continuation.
  gasSide = false,
) {
  const { atmosphere, pole, spinRate } = body
  const radius = Math.sqrt(p.x * p.x + p.y * p.y + p.z * p.z)
  const altitude = radius - body.radius
  if (!(
    body.radius > 0 &&
    radius > 0 &&
    massKg > 0 &&
    Number.isFinite(radius + massKg + body.radius)
  ))
    throw new RangeError('Invalid radius or mass')

  // Same sea-level floor and open top as flight telemetry.
  let density = 0
  let pressure = 0
  if (atmosphere) {
    const { scaleHeight, top } = atmosphere
    if (!(
      scaleHeight > 0 &&
      top > 0 &&
      atmosphere.density > 0 &&
      atmosphere.pressure > 0 &&
      Number.isFinite(scaleHeight + top + atmosphere.density + atmosphere.pressure)
    ))
      throw new RangeError('Invalid atmosphere')
    if (gasSide || altitude < top) {
      const fraction = Math.exp(-Math.max(0, altitude) / scaleHeight)
      density = atmosphere.density * fraction
      pressure = atmosphere.pressure * fraction
    }
  }

  // u = v − Ω × r. No normalization, including at zero relative speed.
  const x = v.x - spinRate * (pole.y * p.z - pole.z * p.y)
  const y = v.y - spinRate * (pole.z * p.x - pole.x * p.z)
  const z = v.z - spinRate * (pole.x * p.y - pole.y * p.x)
  const speed = Math.sqrt(x * x + y * y + z * z)
  const factor = dragFactor(density, speed)
  const rate = factor / massKg
  const dissipation = factor * speed * speed
  const inertial = -factor * (x * v.x + y * v.y + z * v.z)
  if (!Number.isFinite(speed + rate + dissipation + Math.abs(inertial) + rate * speed))
    throw new RangeError('Invalid drag')

  out.acceleration.x = -rate * x
  out.acceleration.y = -rate * y
  out.acceleration.z = -rate * z
  out.density = density
  out.pressurePa = pressure
  out.dynamicPa = 0.5 * density * speed * speed
  out.speed = speed
  out.dissipationW = dissipation
  out.inertialW = inertial
  out.dragRate = rate
}

export function publishAir(
  out: AirReading,
  bodyId: string | null,
  air: ReturnType<typeof airSample>,
) {
  out.bodyId = bodyId
  out.density = bodyId ? air.density : 0
  out.speed = bodyId ? air.speed : 0
  out.pressurePa = bodyId ? air.pressurePa : 0
  out.dynamicPa = bodyId ? air.dynamicPa : 0
  out.dissipationW = bodyId ? air.dissipationW : 0
}
