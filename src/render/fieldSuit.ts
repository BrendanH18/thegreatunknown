import { CylinderGeometry, Group, SphereGeometry, Vector3, type Material } from 'three/webgpu'
import { FieldPart, glass, lamp, metal, signal } from './fieldGeometry'

const cloth = 0xeee9db
const pearl = 0xc3cbd0
const seam = 0x74808b
const joint = 0x354353
const rubber = 0x202734
const alloy = metal + 0x93a2ad
const copper = metal + 0xd5823f
const orange = 0xed5823
const ice = signal + 0xc0e6ff
const amber = signal + 0xff953f
const sides = [-1, 1]

function helmet() {
  const p = new FieldPart()
  p.orb(cloth, 0, 0.014, 0, 0.204, 0.213, 0.214, 32)
  // Nested convex windows wrap around the temples. Shorten the end rows
  // of the spherical patch to radius the corners of the pressure seal.
  function window(colour: number, arc: number, half: number, r: number) {
    const shape = new SphereGeometry(
      1,
      28,
      16,
      1.5 * Math.PI - arc,
      arc * 2,
      Math.PI / 2 - half,
      2 * half,
    )
    const v = shape.getAttribute('position')
    const n = shape.getAttribute('normal')
    const point = new Vector3()
    for (let i = 0; i < v.count; i++) {
      const row = Math.floor(i / 29) / 8 - 1
      const angle = ((i % 29) / 14 - 1) * arc * (1 - 0.16 * row ** 6)
      point.set(
        -Math.sin(angle) * Math.cos(row * half),
        -Math.sin(row * half),
        -Math.cos(angle) * Math.cos(row * half),
      )
      v.setXYZ(i, point.x, point.y, point.z)
      n.setXYZ(i, point.x, point.y, point.z)
    }
    p.add(shape.scale(r, r * 1.02, r * 1.08), colour, 0, 0.008, -0.009)
  }
  window(rubber, 1.23, 0.74, 0.214)
  window(copper, 1.13, 0.663, 0.219)
  window(glass + 0xe59b43, 1.077, 0.615, 0.223)
  for (const side of sides) {
    p.orb(joint, side * 0.192, 0.006, 0.008, 0.039, 0.084, 0.083)
    p.orb(pearl, side * 0.206, 0.006, 0.008, 0.03, 0.066, 0.065)
    p.shell(joint, side * 0.199, 0.055, -0.08, 0.081, 0.08, 0.131, 0.016)
    p.shell(alloy, side * 0.199, 0.055, -0.134, 0.073, 0.069, 0.047, 0.013)
    p.orb(lamp + 0xfff4dc, side * 0.199, 0.055, -0.157, 0.027, 0.027, 0.008)
    p.pipe(
      seam,
      0.008,
      [side * 0.21, 0.005, 0.024],
      [side * 0.19, -0.07, 0.082],
      [side * 0.07, -0.126, 0.138],
    )
  }
  p.shell(joint, 0, -0.044, 0.2, 0.154, 0.06, 0.037, 0.012)
  p.box(orange, 0, -0.044, 0.22, 0.128, 0.027, 0.01)
  return p
}

function torso() {
  const p = new FieldPart()
  p.orb(cloth, 0, 0.027, 0, 0.225, 0.174, 0.164)
  p.sleeve(
    cloth,
    [
      [0, 0.2],
      [0.083, 0.196],
      [0.1, 0.215],
      [0.115, 0.2],
      [0.134, 0.217],
      [0.155, 0.206],
      [0.22, 0.228],
      [0.34, 0.246],
      [0.431, 0.25],
      [0.501, 0.163],
      [0.512, 0.116],
    ],
    0.76,
  )
  p.ring(joint, 0.078, 0.217, 0.062, 0.171)
  p.ring(alloy, 0.112, 0.22, 0.013, 0.174)
  p.ring(rubber, 0.501, 0.178, 0.055)
  p.ring(alloy, 0.526, 0.187, 0.036)
  p.ring(orange, 0.551, 0.186, 0.02)
  p.ring(joint, 0.569, 0.178, 0.018)
  // Chest control unit, battery door, switches and breathing circuit.
  p.shell(joint, 0, 0.346, -0.158, 0.29, 0.211, 0.135, 0.028)
  p.shell(pearl, 0, 0.35, -0.213, 0.267, 0.193, 0.074, 0.017)
  p.box(rubber, 0, 0.38, -0.252, 0.225, 0.081, 0.013)
  for (let i = 0; i < 5; i++) {
    p.box(i === 4 ? amber : ice, -0.084 + i * 0.035, 0.37, -0.261, 0.021, 0.02, 0.008)
    p.box(i === 0 ? orange : joint, -0.084 + i * 0.042, 0.305, -0.257, 0.029, 0.027, 0.017)
  }
  // The back is the normal flight view. Separate the pack's insulated
  // shroud, radiator, exposed canisters and removable lower cartridge.
  p.shell(joint, 0, 0.305, 0.177, 0.405, 0.574, 0.164, 0.04)
  p.shell(cloth, 0, 0.373, 0.265, 0.398, 0.464, 0.178, 0.039)
  p.shell(pearl, 0, 0.082, 0.271, 0.359, 0.127, 0.148, 0.022)
  p.box(joint, 0, 0.087, 0.345, 0.27, 0.069, 0.015)
  p.shell(alloy, 0, 0.463, 0.351, 0.325, 0.185, 0.045, 0.016)
  p.box(rubber, 0, 0.465, 0.375, 0.288, 0.14, 0.012)
  for (let i = 0; i < 6; i++) p.box(seam, 0, 0.411 + i * 0.022, 0.386, 0.283, 0.009, 0.016)
  p.box(orange, 0, 0.292, 0.355, 0.36, 0.108, 0.012)
  p.box(rubber, 0, 0.198, 0.355, 0.292, 0.049, 0.014)
  for (let i = 0; i < 3; i++) p.box(ice, -0.105 + i * 0.05, 0.198, 0.364, 0.035, 0.015, 0.006)
  p.box(amber, 0.105, 0.198, 0.364, 0.04, 0.015, 0.006)
  for (const s of sides) {
    p.box(cloth, s * 0.034, 0.289, 0.364, 0.097, 0.023, 0.009, -s * 0.63)
    p.box(alloy, s * 0.15, 0.089, 0.354, 0.021, 0.075, 0.026)
    p.shell(seam, s * 0.19, 0.308, 0.25, 0.057, 0.353, 0.109, 0.023)
    p.box(orange, s * 0.19, 0.292, 0.263, 0.064, 0.103, 0.12)
    p.pipe(
      rubber,
      0.024,
      [s * 0.196, 0.158, 0.259],
      [s * 0.227, 0.085, 0.125],
      [s * 0.217, 0.089, -0.115],
      [s * 0.123, 0.179, -0.196],
    )
    p.orb(alloy, s * 0.117, 0.19, -0.152, 0.049, 0.05, 0.056)
    p.orb(copper, s * 0.117, 0.19, -0.192, 0.036, 0.036, 0.028)
  }
  p.box(joint, 0.167, 0.582, 0.237, 0.043, 0.109, 0.061)
  p.add(new CylinderGeometry(0.004, 0.008, 0.193, 6), rubber, 0.167, 0.721, 0.237)
  p.orb(amber, 0.167, 0.817, 0.237, 0.009, 0.012, 0.009, 8)
  return p
}

function shoulder() {
  const p = new FieldPart()
  p.orb(cloth, 0, -0.015, 0, 0.116, 0.126, 0.132)
  p.sleeve(
    cloth,
    [
      [-0.315, 0.079],
      [-0.279, 0.098],
      [-0.259, 0.089],
      [-0.235, 0.1],
      [-0.196, 0.096],
      [-0.135, 0.108],
      [-0.075, 0.101],
    ],
    1.05,
  )
  p.ring(joint, -0.113, 0.113, 0.045, 0.12)
  p.ring(orange, -0.16, 0.109, 0.05, 0.114)
  p.ring(alloy, -0.195, 0.106, 0.013, 0.11)
  p.orb(joint, 0, -0.315, 0, 0.087, 0.092, 0.095)
  p.orb(pearl, 0.071, -0.315, 0, 0.027, 0.065, 0.065)
  return p
}

function glove() {
  const p = new FieldPart()
  p.sleeve(cloth, [
    [-0.255, 0.063],
    [-0.187, 0.079],
    [-0.141, 0.095],
    [-0.095, 0.09],
    [-0.074, 0.098],
    [-0.04, 0.08],
    [-0.018, 0.076],
  ])
  p.ring(joint, -0.225, 0.084, 0.064)
  p.ring(copper, -0.252, 0.085, 0.02)
  p.orb(pearl, 0, -0.319, 0, 0.063, 0.087, 0.074)
  p.orb(joint, -0.046, -0.343, -0.053, 0.03, 0.053, 0.037, 8)
  for (let i = 0; i < 4; i++)
    p.orb(
      rubber,
      -0.01,
      -0.393 + 0.009 * Math.abs(i - 1),
      -0.048 + i * 0.032,
      0.043,
      0.045,
      0.02,
      8,
    )
  p.shell(pearl, 0.075, -0.13, 0, 0.049, 0.144, 0.142, 0.016)
  p.box(joint, 0.101, -0.129, 0, 0.01, 0.1, 0.086)
  return p
}

function thigh() {
  const p = new FieldPart()
  p.orb(cloth, 0, -0.08, 0, 0.116, 0.164, 0.131)
  p.sleeve(
    cloth,
    [
      [-0.41, 0.085],
      [-0.367, 0.103],
      [-0.352, 0.099],
      [-0.322, 0.114],
      [-0.291, 0.105],
      [-0.219, 0.117],
      [-0.13, 0.119],
      [-0.064, 0.108],
    ],
    1.09,
  )
  p.ring(seam, -0.185, 0.118, 0.036, 0.132)
  p.shell(pearl, 0.102, -0.211, 0, 0.073, 0.184, 0.196, 0.021)
  p.box(joint, 0.14, -0.18, 0, 0.014, 0.036, 0.167)
  p.orb(joint, 0, -0.433, 0, 0.103, 0.106, 0.118)
  return p
}

function shin() {
  const p = new FieldPart()
  p.orb(pearl, 0, -0.014, -0.078, 0.096, 0.107, 0.066)
  p.sleeve(
    cloth,
    [
      [-0.387, 0.079],
      [-0.35, 0.102],
      [-0.327, 0.095],
      [-0.305, 0.106],
      [-0.256, 0.099],
      [-0.161, 0.111],
      [-0.104, 0.109],
      [-0.075, 0.096],
      [-0.034, 0.083],
    ],
    1.08,
  )
  p.ring(joint, -0.157, 0.113, 0.043, 0.124)
  p.ring(orange, -0.2, 0.112, 0.042, 0.122)
  p.ring(alloy, -0.365, 0.107, 0.042, 0.113)
  return p
}

function boot() {
  const p = new FieldPart()
  p.orb(joint, 0, 0.022, 0, 0.099, 0.109, 0.11)
  p.shell(pearl, 0, -0.023, -0.049, 0.205, 0.14, 0.317, 0.045)
  p.shell(rubber, 0, -0.093, -0.05, 0.215, 0.054, 0.347, 0.017)
  p.shell(joint, 0, -0.032, -0.177, 0.208, 0.09, 0.084, 0.025)
  p.box(alloy, 0, -0.025, 0.105, 0.136, 0.055, 0.027)
  return p
}

const down = new Vector3(0, -1, 0)
const length = 0.433
const ankle = 0.12

export function fieldSuit(material: Material) {
  const root = new Group()
  root.name = 'Survey suit'
  const chest = torso().mesh('Life support', material)
  const head = helmet().mesh('Pressure helmet', material)
  head.position.set(0, 0.742, -0.029)
  chest.add(head)
  root.add(chest)
  const upper = shoulder().mesh('Shoulder', material)
  const lower = glove().mesh('Gauntlet', material)
  const leg = thigh().mesh('Thigh', material)
  const calf = shin().mesh('Shin', material)
  const shoe = boot().mesh('Boot', material)
  const limbs = sides.map((side) => {
    const arm = upper.clone()
    const forearm = lower.clone()
    const thigh = leg.clone()
    const shin = calf.clone()
    const boot = shoe.clone()
    arm.position.set(side * 0.276, 0.392, 0)
    forearm.position.y = -0.315
    arm.add(forearm)
    chest.add(arm)
    root.add(thigh, shin, boot)
    arm.scale.x = thigh.scale.x = shin.scale.x = boot.scale.x = side
    return { side, arm, forearm, thigh, shin, boot, lift: 0 }
  })
  const span = new Vector3()
  const bend = new Vector3()
  const normal = new Vector3()
  let cycle = 0

  // Integrate phase over accepted travel, never over wall time. A brisk
  // stride has a shorter support interval, with both boots briefly free.
  function pose(
    travel: number,
    speed: number,
    gravity: number,
    reduced: boolean,
    sideways: number,
    forward: number,
    grade: Vector3,
  ) {
    const walking = Math.min(1, Math.abs(speed) / 0.65)
    const light = Math.max(0, 1 - gravity / 9.81)
    const brisk = Math.max(0, Math.min(1, (speed - 2) / 2))
    const stride = 1.3 + 0.14 * light + brisk * 0.8
    const support = 0.5 - brisk * 0.18
    cycle = walking ? (cycle + travel / stride) % 1 : 0
    const motion = reduced ? 0 : walking
    const swing = Math.cos((cycle + (0.5 - support) * 0.5) * Math.PI * 2) * motion
    const reach = walking * stride * support * (reduced ? 0.24 : 0.5)
    const spread = reach * Math.abs(sideways) * 0.4
    normal.set(-grade.x, 1, -grade.z).normalize()
    // Fit the pelvis to the lower foot's reach on a slope. Both knee
    // solutions must have room for the same fixed femur and tibia.
    const legSpan = (2 * length - 0.014) ** 2
    let hip = ankle + Math.sqrt(legSpan - (reduced ? reach ** 2 : 0))
    for (const limb of limbs) {
      const { side, thigh, boot } = limb
      const phase = (cycle + (side > 0 ? 0.5 : 0)) % 1
      const step = Math.max(0, (phase - support) / (1 - support))
      const along =
        reach * (phase < support ? 1 - (2 * phase) / support : 2 * step * step * (3 - 2 * step) - 1)
      const arc = Math.sin(step * Math.PI)
      const lift = walking * (reduced ? 0.043 : 0.107 + light * 0.036 + brisk * 0.022) * arc ** 2
      limb.lift = lift
      const x = side * (0.13 + spread) + 0.4 * along * sideways
      const z = -along * forward
      boot.position.set(x, lift + x * grade.x + z * grade.z, z).addScaledVector(normal, ankle)
      boot.quaternion.setFromUnitVectors(down, span.copy(normal).negate())
      boot.rotateY(-side * 0.055)
      boot.rotateX(-0.22 * motion * arc * Math.sin(2 * Math.PI * step))
      thigh.position.x = side * 0.124
      const lateral = boot.position.x - thigh.position.x
      hip = Math.min(
        hip,
        boot.position.y + Math.sqrt(legSpan - lateral ** 2 - boot.position.z ** 2),
      )
    }
    chest.position.set(0, hip, 0)
    chest.rotation.set(-motion * 0.056, swing * 0.082 * forward, -swing * 0.023)
    head.rotation.y = -chest.rotation.y * 0.8
    for (const { side, arm, forearm, thigh, shin, boot } of limbs) {
      thigh.position.y = hip
      span.subVectors(boot.position, thigh.position)
      const flex = Math.sqrt(Math.max(0, length ** 2 - span.lengthSq() / 4))
      bend.set(0, 0, -1).projectOnPlane(span).normalize()
      shin.position.lerpVectors(thigh.position, boot.position, 0.5).addScaledVector(bend, flex)
      thigh.quaternion.setFromUnitVectors(
        down,
        span.subVectors(shin.position, thigh.position).normalize(),
      )
      shin.quaternion.setFromUnitVectors(
        down,
        span.subVectors(boot.position, shin.position).normalize(),
      )
      arm.rotation.set(
        -0.13 + side * swing * 0.31 * forward,
        0,
        side * (0.13 + 0.105 * Math.abs(sideways) * motion),
      )
      forearm.rotation.x = 0.46 + 0.19 * motion + side * swing * 0.09
    }
  }
  return { root, head, limbs, pose }
}
