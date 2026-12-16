import { defaultSettings } from '../core'
import type { GravitySource, Session } from '../core/contracts'

// The score needs a location and an orbital state, never a live game.
// Keep one synthetic Earth snapshot at 400 km with no controls or cues.
export function checkSession(): Session {
  const zero = { x: 0, y: 0, z: 0 }
  const primary: GravitySource = {
    body: {
      id: 'earth',
      name: 'Earth',
      kind: 'ocean',
      parentId: null,
      radius: 6371000,
      mu: 3.986e14,
      mass: 5.972e24,
      orbit: null,
      pole: { x: 0, y: 0, z: 1 },
      spinRate: 0,
      primeMeridian: 0,
      temperature: 288,
      composition: '',
      color: 0,
    },
    frame: { id: 'earth', parent: null, position: zero, velocity: zero },
    soi: Infinity,
  }
  const altitude = 400000
  const radius = primary.body.radius + altitude
  const speed = Math.sqrt(primary.body.mu / radius)
  return {
    flight: {
      time: 0,
      warp: 1,
      paused: false,
      rails: false,
      primary,
      sources: [primary],
      target: null,
      altitude,
      density: 0,
      nodes: [],
      trajectory: null,
      ship: {
        frameId: primary.frame.id,
        position: { x: radius, y: 0, z: 0 },
        velocity: { x: 0, y: speed, z: 0 },
        attitude: { ...zero, w: 1 },
        angularVelocity: zero,
        hold: 'manual',
        dryMass: 12000,
        fuel: 18000,
        heat: 0,
        integrity: 1,
        deltaV: 0,
        landed: false,
      },
      orbit: {
        periapsis: radius,
        apoapsis: radius,
        period: (2 * Math.PI * radius) / speed,
        eccentricity: 0,
        energy: -0.5 * speed * speed,
      },
      controls: { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 },
    },
    journal: {
      mode: 'sol',
      seed: 1,
      discoveries: [],
      visited: [],
      sampled: [],
      upgrades: { engine: 0, scanner: 0, shield: 0, jump: 0 },
      data: 0,
      resources: 0,
      objective: '',
      cooldown: 0,
    },
    settings: { ...defaultSettings(), reducedMotion: true, volume: 0.18 },
    view: 'chase',
    panel: 'flight',
    scanProgress: 0,
    message: '',
    debug: null,
  }
}
