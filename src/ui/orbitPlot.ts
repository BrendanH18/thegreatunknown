import type { Body, Flight, PathPoint, Vec3 } from '../core/contracts'
import { brush, chartSurface, type ChartSurface } from './chartSurface'
import { burnName, cross, norm, type Leg } from './orbitPlan'
import { measure } from './readings'

function dot(a: Vec3, b: Vec3) {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

// Unfold successive orbital planes about the shared burn radius. Each
// short W4 arc sweeps less than π between samples. Accumulate that sweep
// in the direction of travel, keeping true radii even across a reversal.
// The orientation between different planes is deliberately discarded.
export function unfold(points: readonly PathPoint[], { first, last }: Leg, slope: number) {
  let angle = 0,
    outer = 0,
    far = 0,
    near = Infinity
  const vertices = []
  for (let i = first; i <= last; i++) {
    const { position, time } = points[i]!
    if (i > first) {
      const prior = points[i - 1]!.position
      angle -= Math.atan2(norm(cross(prior, position)), dot(prior, position))
    }
    const radius = norm(position)
    if (radius > far * 1.00001) {
      far = radius
      outer = angle
    }
    near = Math.min(near, radius)
    vertices.push({ angle, radius, time, x: 0, y: 0, burn: -1 })
  }
  for (const v of vertices) {
    v.angle += slope - outer
    v.x = v.radius * Math.cos(v.angle)
    v.y = v.radius * Math.sin(v.angle)
  }
  return { vertices, near }
}

export type Track = ReturnType<typeof unfold>['vertices']

// Snap to a segment of the displayed prediction, never through an SOI gap.
export function timeAt(track: Track, x: number, y: number, initial: number) {
  let best = Infinity,
    time = initial
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1]!,
      b = track[i]!
    const dx = b.x - a.x,
      dy = b.y - a.y
    const length = dx * dx + dy * dy
    if (!length || a.time === b.time) continue
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / length))
    const d = Math.hypot(a.x + t * dx - x, a.y + t * dy - y)
    const candidate = a.time + t * (b.time - a.time)
    if (
      d < best - 0.25 ||
      (Math.abs(d - best) <= 0.25 && Math.abs(candidate - initial) < Math.abs(time - initial))
    ) {
      best = d
      time = candidate
    }
  }
  return time
}

function sameVector(a: Vec3, b: Vec3) {
  return a.x === b.x && a.y === b.y && a.z === b.z
}

type OrbitView = {
  flight: Flight
  body: Body
  leg: Leg
  detail: boolean
  cursor: number
  safe: boolean
  /** The first burn is the autopilot's. */
  automatic: boolean
  lesson: boolean
}

// Session data is borrowed. Compare the actual samples, including velocity
// for apsis labels, without retaining a live trajectory or copying it on drag.
export function orbitPlot(canvas: HTMLCanvasElement) {
  const surface = chartSurface(canvas)
  let samples: PathPoint[] = []
  let previous: (string | number | boolean | undefined)[] = []
  let view: ReturnType<typeof plot>
  return {
    dispose: surface.dispose,
    clear() {
      view = undefined
      samples = []
      if (canvas.width) canvas.width = 0
      canvas.ariaDescription = 'No path'
    },
    draw(request: OrbitView, planChanged: boolean) {
      const { flight, body, leg, detail, cursor, safe, automatic } = request
      const { points, closest } = flight.trajectory!
      const samePath =
        flight.paused &&
        samples.length === points.length &&
        points.every((p, i) => {
          const s = samples[i]!
          return (
            p.time === s.time &&
            p.frameId === s.frameId &&
            sameVector(p.position, s.position) &&
            sameVector(p.velocity, s.velocity)
          )
        })
      const inputs = [
        body.id,
        body.name,
        body.color,
        body.radius,
        leg.first,
        leg.last,
        detail,
        cursor,
        safe,
        automatic,
        request.lesson,
        closest?.time,
      ]
      if (
        !surface.prepare() &&
        view &&
        !planChanged &&
        samePath &&
        inputs.every((value, i) => Object.is(value, previous[i]))
      )
        return view
      previous = inputs
      if (!samePath)
        samples = flight.paused
          ? points.map(({ time, frameId, position, velocity }) => ({
              time,
              frameId,
              position: { ...position },
              velocity: { ...velocity },
            }))
          : []
      view = plot(surface, request)
      return view
    },
  }
}

function plot(
  surface: ChartSurface,
  { flight, body, leg, detail, cursor, safe, automatic, lesson }: OrbitView,
) {
  const { canvas, width: w, height: h, dpr } = surface
  if (!w || !h) return
  const g = canvas.getContext('2d')!
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, w, h)
  const gold = safe ? '#ffeb80' : '#ffc477'
  const blue = safe ? '#9bedff' : '#84d7ff'
  const ice = '#d6e9fc'
  // The page behind the chart follows a forced theme. The body's core and
  // the callouts keep their own dark backing, so ink on those stays ice.
  const forced = surface.forced.matches
  const ink = forced ? getComputedStyle(canvas).color : ice
  const points = flight.trajectory!.points
  const { first, last } = leg
  const { vertices: local, near } = unfold(points, leg, -Math.atan2(h * 0.68, w))
  let right = body.radius,
    bottom = right,
    left = -right,
    top = -right
  for (const v of local) {
    left = Math.min(left, v.x)
    right = Math.max(right, v.x)
    top = Math.min(top, v.y)
    bottom = Math.max(bottom, v.y)
  }
  const focus = Math.max(body.radius, near) * 2.15
  const fit = Math.min((w * 0.79) / (right - left), (h * 0.77) / (bottom - top))
  const closeScale = Math.min(w * 0.79, h * 0.77) / (2 * focus)
  const canZoom = closeScale > fit * 1.05
  if (detail && canZoom) {
    right = bottom = focus
    top = left = -right
  }
  const scale = detail && canZoom ? closeScale : fit
  if (!(scale > 0 && Number.isFinite(scale))) return
  const cx = w / 2 - ((left + right) * scale) / 2,
    cy = h / 2 - ((top + bottom) * scale) / 2
  for (const v of local) {
    v.x = cx + scale * v.x
    v.y = cy + scale * v.y
  }

  const { line, circle } = brush(g)
  const unit = Math.min(110, w / 4) / scale
  const base = 10 ** Math.floor(Math.log10(unit))
  const metres = base * (unit >= base * 5 ? 5 : unit >= base * 2 ? 2 : 1)
  const bar = metres * scale
  g.strokeStyle = '#83baf126'
  for (let i = 1; i < 40 && i * bar < w + h; i++) {
    circle(cx, cy, i * bar)
    g.stroke()
  }
  for (let i = 0; i < 12; i++) {
    const theta = (i * Math.PI) / 6
    line(cx, cy, cx + (w + h) * Math.cos(theta), cy + (w + h) * Math.sin(theta))
  }
  const r = body.radius * scale
  const tint = '#' + body.color.toString(16).padStart(6, '0')
  circle(cx, cy, r)
  const limb = g.createRadialGradient(cx, cy, 0, cx, cy, r)
  limb.addColorStop(0, '#071628')
  limb.addColorStop(0.85, tint + '40')
  limb.addColorStop(1, tint + 'ab')
  g.fillStyle = limb
  g.fill()
  g.strokeStyle = ink
  g.stroke()
  g.textAlign = 'center'
  g.font = '500 15px system-ui'
  const span = g.measureText(body.name).width
  if (span < r * 1.5) {
    if (forced) {
      g.fillStyle = '#071628'
      g.fillRect(cx - span / 2 - 6, cy - 11, span + 12, 22)
    }
    g.fillStyle = ice
    g.fillText(body.name, cx, cy + 5)
  }

  const labels: { x: number; y: number; text: string; color: string }[] = []
  function mark(i: number, text: string, color: string) {
    const v = local[i - first]!
    const same = labels.find((l) => l.x === v.x && l.y === v.y)
    if (same && same.text === text) return
    if (same && color === blue) same.text = text + ' · ' + same.text
    else labels.push({ ...v, text, color })
  }
  if (first) mark(first, 'SOI in', ice)
  if (last < points.length - 1) mark(last, 'SOI out', ice)
  let readout = 'Lowest sample · Altitude ' + measure(near - body.radius)
  g.lineWidth = 2
  g.strokeStyle = blue
  g.beginPath()
  let previous = 0
  for (let i = first; i <= last; i++) {
    const p = points[i]!,
      v = local[i - first]!
    g.lineTo(v.x, v.y)
    // Closest to Earth repeats the near side during the Earth lesson, unless
    // the path ends there. The
    // numeric encounter remains in Flight model and units.
    if (
      p.time === flight.trajectory!.closest?.time &&
      (!lesson || flight.target?.body.id !== body.id || p === points.at(-1))
    )
      mark(i, 'Closest', '#fff')
    if (i > first && p.time === points[i - 1]!.time) {
      const index = flight.nodes.findIndex((n) => n.time === p.time)
      v.burn = index
      mark(i, index < 0 ? 'Impulse' : burnName(index, automatic), gold)
      previous = 0
    }
    // Sampled apsides only. Never infer a turning point across a velocity jump.
    const rate = dot(p.position, p.velocity)
    const direction =
      Math.abs(rate) < 1e-8 * norm(p.position) * norm(p.velocity) ? 0 : Math.sign(rate)
    if (previous * direction < 0) {
      const prior = points[i - 1]!
      mark(
        Math.abs(dot(prior.position, prior.velocity)) < Math.abs(rate) ? i - 1 : i,
        direction > 0 ? 'Pe' : lesson && w >= 420 ? 'Ap · Apoapsis' : 'Ap',
        blue,
      )
    }
    if (direction) previous = direction
  }
  g.stroke()
  g.lineWidth = 1
  if (!first) mark(first, 'Ship', '#fff')
  const used: { x: number; y: number; span: number }[] = []
  g.font = '600 12px system-ui'
  for (const { x, y, text, color } of labels) {
    if (x < 0 || x > w || y < 0 || y > h) continue
    g.fillStyle = color
    g.strokeStyle = '#07111f'
    if (color === gold) {
      g.fillRect(x - 5, y - 5, 10, 10)
      g.strokeRect(x - 5, y - 5, 10, 10)
    } else {
      circle(x, y, 4)
      g.fill()
      g.stroke()
    }
    // Keep both exact positions, but give the draggable node the callout
    // when a short lead puts the ship and ignition a few pixels apart.
    if (
      lesson &&
      text === 'Ship' &&
      labels.some((l) => l.color === gold && Math.hypot(x - l.x, y - l.y) < 32)
    )
      continue
    const span = g.measureText(text).width / 2 + 6
    placement: for (const dy of [-24, 24, -48, 48, 0, -70, 70])
      for (const side of [1, -1]) {
        const u = x + side * (x > cx ? 1 : -1) * (span + 16),
          v = y + dy
        if (
          u < span ||
          u > w - span ||
          v < 11 ||
          v > h - 11 ||
          (v > h - 42 && u + span > w - 135) ||
          (Math.abs(cx - u) < span + Math.min(r, 28) && Math.abs(cy - v) < Math.min(r, 28) + 10) ||
          labels.some((l) => Math.abs(l.x - u) < span + 11 && Math.abs(l.y - v) < 21) ||
          used.some((t) => Math.abs(t.x - u) < t.span + span && Math.abs(t.y - v) < 22)
        )
          continue
        used.push({ x: u, y: v, span })
        g.strokeStyle = color
        line(x, y, u, v)
        g.fillStyle = '#07111ff5'
        g.fillRect(u - span, v - 10, 2 * span, 20)
        g.fillStyle = color
        g.fillText(text, u, v + 4)
        break placement
      }
  }
  // Interpolate radius and swept angle independently between samples.
  for (let i = first + 1; i <= last; i++) {
    const t = points[i - 1]!.time,
      end = points[i]!.time
    if (cursor >= t && cursor <= end && end > t) {
      const a = local[i - first - 1]!,
        b = local[i - first]!
      const f = (cursor - t) / (end - t)
      const radius = a.radius + f * (b.radius - a.radius)
      const angle = a.angle + f * (b.angle - a.angle)
      const approximate = f === 0 || f === 1 ? '' : '≈'
      readout =
        '○ Radius ' +
        approximate +
        measure(radius) +
        ' · Altitude ' +
        approximate +
        measure(radius - body.radius)
      circle(cx + scale * radius * Math.cos(angle), cy + scale * radius * Math.sin(angle), 10)
      g.strokeStyle = gold
      g.lineWidth = 2
      g.stroke()
      break
    }
  }
  g.lineWidth = 1
  g.strokeStyle = g.fillStyle = ink
  g.textAlign = 'right'
  const value = measure(metres).replace(/\.0+ /, ' ')
  g.fillText(value, w - 16, h - 21)
  line(w - 16, h - 12, w - 16 - bar, h - 12)
  for (const x of [w - 16, w - 16 - bar]) line(x, h - 16, x, h - 10)
  const description = value + ' per ring. ' + labels.map((l) => l.text).join(', ')
  if (canvas.ariaDescription !== description) canvas.ariaDescription = description
  return { canZoom, readout, track: local }
}
