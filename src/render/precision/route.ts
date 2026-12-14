import type { Body, CameraPose, Frame, Session } from '../../core/contracts'

export const au = 149_597_870_700
export const radius = 6_371_000
export const altitudes = [
  10,
  10.003,
  10.02,
  10.1,
  100,
  1000,
  1006,
  1010,
  1011,
  1024,
  5000,
  400_000,
  7e6,
  5e7,
  2e8,
  2.5e8,
  3e8,
  3.5e8,
  4e8,
  5e8,
  6e8,
  7e8,
  8e8,
  9e8,
  1e9,
  2e9,
  1e10,
  au,
]
export const markers = [
  // x, y, width and elevation of a square above the reference sphere
  [2.25, 1.35, 0.4, 0.35],
  [225, 135, 40, 0.35],
  [1.5e6, 0.9e6, 240_000, 0.35],
] as const

function xyz(x = 0, y = 0, z = 0) {
  return { x, y, z }
}

// Independent 3-4-5 tilt about Y. The camera looks toward the north pole.
function inertial(x: number, y: number, z: number) {
  return xyz(0.8 * x + 0.6 * z, y, -0.6 * x + 0.8 * z)
}

function frame(id: string, parent: Frame | null, position = xyz()): Frame {
  return { id, parent, position, velocity: xyz() }
}

function source(frame: Frame, radius: number, parentId: string | null) {
  const body: Body = {
    id: frame.id,
    name: frame.id,
    kind: parentId ? 'rocky' : 'star',
    parentId,
    radius,
    mass: 1,
    mu: 1,
    orbit: null,
    pole: xyz(0.6, 0, 0.8),
    spinRate: 0,
    primeMeridian: 0,
    temperature: 0,
    composition: '',
    color: 0x529cec,
  }
  return { body, frame, soi: Infinity }
}

export function sample(h: number) {
  const sun = frame('sun', frame('galaxy', null), xyz(9e20, -1e21, 1e21))
  const earth = frame('earth', sun, inertial(-0.8 * au, 0, -0.6 * au))
  const tile = frame('local/earth/0', earth, inertial(0, 0, radius))
  const z = Math.sqrt((radius + h) ** 2 - (h / 10) ** 2)
  const ship = frame('ship', tile, inertial(h / 10, 0, z - radius))
  const plate = frame('plate', ship, inertial(-1.65, -0.9, -4))
  const primary = source(earth, radius, 'sun')
  const sources = [source(sun, 696e6, null), primary, source(plate, 0.5, 'earth')]
  const pose: CameraPose = {
    frame: h < 5000 ? tile : h < 3e8 ? earth : sun,
    position:
      h < 5000
        ? ship.position
        : h < 3e8
          ? inertial(h / 10, 0, z)
          : inertial(h / 10 - 0.8 * au, 0, z - 0.6 * au),
    attitude: { x: 0, y: Math.sqrt(0.1), z: 0, w: Math.sqrt(0.9) },
    fov: 60,
  }
  const session: Session = {
    flight: {
      sources,
      time: 42,
      primary,
      altitude: h,
      warp: 1,
      paused: true,
      rails: false,
      ship: {
        position: ship.position,
        velocity: ship.velocity,
        frameId: tile.id,
        attitude: pose.attitude,
        angularVelocity: xyz(),
        hold: 'manual',
        dryMass: 1,
        fuel: 0,
        heat: 0,
        integrity: 1,
        deltaV: 0,
        landed: false,
      },
      controls: { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 },
      target: null,
      orbit: { periapsis: 0, apoapsis: null, eccentricity: 0, energy: 0, period: null },
      density: 0,
      nodes: [],
      trajectory: null,
    },
    settings: {
      preset: 'high',
      scale: 1,
      fov: 60,
      reducedMotion: false,
      palette: 'standard',
      subtitles: false,
      volume: 0,
      bindings: {},
    },
    journal: {
      mode: 'sandbox',
      seed: 1,
      discoveries: [],
      visited: [],
      upgrades: { engine: 0, scanner: 0, shield: 0, jump: 0 },
      data: 0,
      resources: 0,
      objective: '',
      cooldown: 0,
      sampled: [],
    },
    panel: 'flight',
    view: 'cockpit',
    scanProgress: 0,
    message: '',
    debug: null,
  }
  return { session, pose }
}
