import type { Body, Frame, Quaternion, State, Vec3 } from './contracts'

// Check the entire ancestry even for identical inputs or a shared cyclic tail.
function depth(frame: Frame): number {
  let fast: Frame | null = frame
  let count = 0
  while (frame.parent) {
    frame = frame.parent
    fast = fast?.parent?.parent ?? null
    if (frame === fast) throw new RangeError('Cyclic frame ancestry')
    count++
  }
  return count
}

function commonAncestor(a: Frame | null, b: Frame | null, difference: number): Frame {
  while (a && b && a !== b) {
    if (difference >= 0) a = a.parent
    if (difference <= 0) b = b.parent
    difference -= Math.sign(difference)
  }
  if (!a || !b) throw new RangeError('Disconnected frames')
  return a
}

// Neumaier compensation retains small terms even when large offsets on the
// two distinct paths cancel. Neither the ancestor nor its parents contribute.
function residual(a: number, b: number, sum: number): number {
  return Math.abs(a) >= Math.abs(b) ? a - sum + b : b - sum + a
}

function difference(from: Frame, to: Frame, ancestor: Frame, field: keyof State, out: Vec3): void {
  if (from === to) {
    out.x = out.y = out.z = 0
    return
  }
  // The first finite term is exact when added to zero. Start there so
  // a direct parent translation needs no compensation. For an ancestor
  // looking down the tree the entire path has negative sign.
  const direction = from === ancestor ? -1 : 1
  const first = direction === 1 ? from : to
  const initial = field === 'position' ? first.position : first.velocity
  let x = direction * initial.x,
    y = direction * initial.y,
    z = direction * initial.z
  // Zero for every finite translation. An invalid infinity still makes
  // its component NaN, as it did in the first compensated addition.
  let cx = x - x,
    cy = y - y,
    cz = z - z
  for (let sign = direction; sign >= -1; sign -= 2) {
    let frame = sign === direction ? first.parent! : to
    while (frame !== ancestor) {
      const v = field === 'position' ? frame.position : frame.velocity
      const a = sign * v.x,
        b = sign * v.y,
        c = sign * v.z
      cx += residual(x, a, x + a)
      cy += residual(y, b, y + b)
      cz += residual(z, c, z + c)
      x += a
      y += b
      z += c
      frame = frame.parent!
    }
  }
  out.x = x + cx
  out.y = y + cy
  out.z = z + cz
}

// Tidal acceleration needs only the displacement. Use the same compensated
// path and ancestry checks without evaluating or storing relative velocity.
export function relativePosition(from: Frame, to: Frame, out: Vec3): void {
  const ancestor = commonAncestor(from, to, depth(from) - depth(to))
  difference(from, to, ancestor, 'position', out)
}

// In a fixed ephemeris the parent links are immutable. Resolve them
// once for this tidal source, still reading fresh coordinates per stage.
export function positionReader(from: Frame, to: Frame) {
  const ancestor = commonAncestor(from, to, depth(from) - depth(to))
  return (out: Vec3) => difference(from, to, ancestor, 'position', out)
}

export function relativeState(from: Frame, to: Frame, out: State): void {
  const ancestor = commonAncestor(from, to, depth(from) - depth(to))
  difference(from, to, ancestor, 'position', out.position)
  difference(from, to, ancestor, 'velocity', out.velocity)
}

export function bodyRotation(body: Body, time: number, out: Quaternion): void {
  // The first two rows of the shortest rotation from +Z to pole give the
  // projected +X and +Y coordinates. Avoid subtracting 1 - x² near ±X.
  const { x, y, z } = body.pole
  const cross = -x * y
  const north = z * (1 + z)
  const meridian =
    y * y + z * z < 1e-16 ? Math.atan2(x * x + north, cross) : Math.atan2(cross, y * y + north)

  // Compose separately so a large accumulated angle cannot round away the basis.
  const basis = meridian / 2
  const half = (body.primeMeridian + body.spinRate * time) / 2
  const scale = 1 / Math.sqrt(2 * (1 + z))
  const cosine = Math.cos(half) * scale
  const sine = Math.sin(half) * scale
  const c = Math.cos(basis) * cosine - Math.sin(basis) * sine
  const s = Math.sin(basis) * cosine + Math.cos(basis) * sine
  // Unit tilt (-y, x, 0, 1+z)/sqrt(2+2z) times a local +Z rotation.
  out.x = -y * c + x * s
  out.y = x * c + y * s
  out.z = (1 + z) * s
  out.w = (1 + z) * c
}
